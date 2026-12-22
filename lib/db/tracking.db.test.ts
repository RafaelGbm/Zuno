/**
 * Teste de integração do acompanhamento (Fase 3) contra o Postgres do Supabase local.
 * Roda com `npm run test:db` (lê .env.local). No `npm test` comum, é pulado.
 * Cria um usuário temporário e apaga tudo no final (as séries de mercado usam datas de 2098+).
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { and, eq, gte, inArray, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDashboard } from '../dashboard/load';
import { recordIncome } from '../income/record-income';
import { loadMonthlyRates, MONTHLY_KEYS } from '../market/monthly';
import type { PlanDraft } from '../plan/draft';
import { EXAMPLE_PLAN } from '../plan/example-plan';
import { claimDelivery, countPushSubscriptions, savePushSubscription } from '../reminders/repository';
import { sendDueReminders } from '../reminders/send';
import { closeDb, getDb } from './client';
import { loadLedger } from './ledger';
import { toPlanDraft } from './mappers';
import { createEmptyPlan, loadPlanBundle, savePlanDraft } from './plan-repository';
import { allocations, goals, marketSnapshots, plans, reminderDeliveries } from './schema';
import {
  loadHistory,
  loadMonthClose,
  loadMonthSpending,
  loadPortfolioFlows,
  loadWealthTransfers,
  recordBalanceReports,
  saveExpenseActual,
  TrackingError,
} from './tracking';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL);

const VAPID = { subject: 'mailto:teste@zuno.local', publicKey: 'pub', privateKey: 'priv' };

const salary = (amount: number, receivedOn: string, referenceMonth: string) => ({
  amount,
  kind: 'salary' as const,
  label: 'Salário completo',
  sourceId: null,
  receivedOn,
  referenceMonth,
});

describe.skipIf(!enabled)('acompanhamento (banco local)', () => {
  const admin = enabled
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
  let userId = '';
  let planId = '';
  let studioId = '';
  let lazerId = '';
  let dizimoId = '';

  const planRow = async () => {
    const [plan] = await getDb().select().from(plans).where(eq(plans.id, planId));
    return plan!;
  };
  const currentDraft = async (): Promise<PlanDraft> => {
    const db = getDb();
    return toPlanDraft(await loadPlanBundle(db, await planRow()), await loadLedger(db, planId));
  };
  /** Marca como feitos os aportes de uma entrada (reserva, meta, carteira), com a data. */
  const markDone = (incomeId: string, at: string) =>
    getDb()
      .update(allocations)
      .set({ status: 'done', doneAt: new Date(at) })
      .where(and(eq(allocations.incomeId, incomeId), inArray(allocations.destination, ['emergency_fund', 'goal', 'portfolio'])));

  beforeAll(async () => {
    const { data, error } = await admin!.auth.admin.createUser({
      email: `teste-${randomUUID()}@zuno.local`,
      password: randomUUID(),
      email_confirm: true,
    });
    if (error || !data.user) throw error ?? new Error('Falha ao criar usuário de teste');
    userId = data.user.id;
    planId = (await createEmptyPlan(getDb(), userId)).id;

    const draft = structuredClone(EXAMPLE_PLAN);
    const lazer = draft.expenses[2];
    if (lazer?.mode === 'fixed') lazer.tracked = true;
    draft.settings.payday = 30;
    expect(await savePlanDraft(getDb(), planId, draft, '2027-01-01')).toEqual({ ok: true });

    const saved = await currentDraft();
    lazerId = saved.expenses[2]!.id!;
    dizimoId = saved.expenses[0]!.id!;
    const [studio] = await getDb().select({ id: goals.id }).from(goals).where(and(eq(goals.planId, planId), eq(goals.name, 'Home studio')));
    studioId = studio!.id;
  });

  afterAll(async () => {
    if (enabled) {
      await getDb()
        .delete(marketSnapshots)
        .where(
          and(
            isNull(marketSnapshots.planId),
            inArray(marketSnapshots.key, Object.values(MONTHLY_KEYS)),
            gte(marketSnapshots.referenceDate, '2098-01-01'),
          ),
        );
    }
    if (userId) await admin!.auth.admin.deleteUser(userId); // apaga o plano em cascata
    await closeDb();
  });

  it('o plano guarda o dia do salário e quais gastos são acompanhados', async () => {
    const draft = await currentDraft();
    expect(draft.settings.payday).toBe(30);
    expect(draft.expenses.map((expense) => [expense.name, expense.mode !== 'annual' && expense.tracked])).toEqual([
      ['Dízimo', false],
      ['Custos do dia a dia', false],
      ['Lazer', true],
    ]);
  });

  it('saldo real: o saldo informado corrige o das transferências (rendimento) e vale para o motor', async () => {
    const january = await recordIncome(getDb(), planId, salary(500_000, '2027-01-05', '2027-01'));
    await markDone(january.incomeId, '2027-01-06T12:00:00Z');

    await recordBalanceReports(
      getDb(),
      planId,
      [
        { target: 'emergency_fund', amount: 36_000 },
        { target: 'goal', goalId: studioId, amount: 352_000 },
        { target: 'portfolio', slot: 'cash', quantity: 0.5 },
      ],
      new Date('2027-01-20T12:00:00Z'),
    );

    const ledger = await loadLedger(getDb(), planId);
    expect(ledger.done.emergency).toBe(36_000);
    expect(ledger.done.goals[studioId]).toBe(352_000);
    expect(ledger.committed.goals[studioId]).toBe(352_000);
    expect(ledger.reconciliation.emergency?.offset).toBe(1_000);
    expect(ledger.reconciliation.goals[studioId]?.reports[0]?.sincePrevious).toBe(2_000);
    expect(ledger.reconciliation.portfolio.cash?.offset).toBeGreaterThan(0);

    // Fevereiro: R$ 350 + R$ 3.520 já guardados; a meta de R$ 7.500 recebe R$ 3.500 e a próxima, nada.
    const february = await recordIncome(getDb(), planId, salary(500_000, '2027-02-05', '2027-02'));
    const studioLine = february.items.find((item) => item.label === 'Home studio');
    expect(studioLine?.amount).toBe(350_000);
    // Março: faltam R$ 480 (sem o rendimento, faltariam R$ 500).
    const march = await recordIncome(getDb(), planId, salary(500_000, '2027-03-05', '2027-03'));
    expect(march.items.find((item) => item.label === 'Home studio')?.amount).toBe(48_000);
  });

  it('não aceita saldo de meta de outro plano', async () => {
    await expect(
      recordBalanceReports(getDb(), planId, [{ target: 'goal', goalId: randomUUID(), amount: 1 }], new Date()),
    ).rejects.toBeInstanceOf(TrackingError);
  });

  it('gasto real: só em gasto acompanhado, um valor por mês (regrava e apaga)', async () => {
    await expect(saveExpenseActual(getDb(), planId, { ruleId: dizimoId, month: '2027-01', amount: 1 })).rejects.toBeInstanceOf(
      TrackingError,
    );

    const bundle = async () => loadPlanBundle(getDb(), await planRow());
    await saveExpenseActual(getDb(), planId, { ruleId: lazerId, month: '2027-01', amount: 25_000 });
    await saveExpenseActual(getDb(), planId, { ruleId: lazerId, month: '2027-01', amount: 42_000 });
    expect(await loadMonthSpending(getDb(), await bundle(), '2027-01')).toEqual([
      { ruleId: lazerId, label: 'Lazer', planned: 30_000, actual: 42_000 },
    ]);

    await saveExpenseActual(getDb(), planId, { ruleId: lazerId, month: '2027-04', amount: 10_000 });
    await saveExpenseActual(getDb(), planId, { ruleId: lazerId, month: '2027-04', amount: null });
    // Abril não tem entrada: o planejado é o valor cadastrado.
    expect(await loadMonthSpending(getDb(), await bundle(), '2027-04')).toEqual([
      { ruleId: lazerId, label: 'Lazer', planned: 30_000, actual: null },
    ]);
  });

  it('as dicas do mês seguinte avisam do gasto que passou (regra 7)', async () => {
    const view = await loadDashboard(await planRow(), '2027-02-10', { month: '2027-02', market: null });
    const note = view.tips.notes.find((item) => item.rule === 'spend_well');
    expect(note?.text.replace(/\s/g, ' ')).toContain('Em janeiro, Lazer passou R$ 120 do planejado');
  });

  it('fechamento do mês: feito × planejado, sequência e pendências antigas', async () => {
    const january = await loadMonthClose(getDb(), planId, '2027-01', []);
    expect(january.status).toBe('partial');
    expect(january.planned).toBe(500_000);
    expect(january.contributed).toBe(405_000);
    expect(january.streak).toEqual({ months: 1, includesMonth: true });

    const march = await loadMonthClose(getDb(), planId, '2027-03', []);
    expect(march.status).toBe('pending');
    expect(march.streak).toEqual({ months: 0, includesMonth: false });
    expect(march.overdue.map((item) => item.month)).toEqual(['2027-01', '2027-02']);
  });

  it('histórico, patrimônio e aportes da carteira', async () => {
    const history = await loadHistory(getDb(), planId);
    expect(history.map((item) => [item.month, item.income, item.planned])).toEqual([
      ['2027-03', 500_000, 500_000],
      ['2027-02', 500_000, 500_000],
      ['2027-01', 500_000, 500_000],
    ]);
    // Janeiro: reserva, meta e carteira feitas; os gastos ficaram pendentes.
    expect(history[2]?.done).toBe(405_000);

    const transfers = await loadWealthTransfers(getDb(), planId);
    expect(transfers.sort((a, b) => a.group.localeCompare(b.group))).toEqual([
      { month: '2027-01', group: 'emergency_fund', amount: 35_000 },
      { month: '2027-01', group: 'goals', amount: 350_000 },
      { month: '2027-01', group: 'portfolio', amount: 20_000 },
    ]);
    expect(await loadPortfolioFlows(getDb(), planId)).toMatchObject([{ month: '2027-01', amount: 20_000 }]);
  });

  it('CDI e IPCA mensais: guarda só meses fechados e não busca de novo no mesmo dia', async () => {
    let calls = 0;
    const fakeFetch = async (url: string | URL | Request) => {
      calls += 1;
      const ipca = String(url).includes('bcdata.sgs.433');
      const body = [
        { data: '01/11/2098', valor: ipca ? '0.36' : '0.97' },
        { data: '01/12/2098', valor: ipca ? '0.52' : '1.05' },
        { data: '01/01/2099', valor: ipca ? '0.16' : '1.12' },
        { data: '01/02/2099', valor: ipca ? '0.10' : '0.40' },
      ];
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    };

    const rates = await loadMonthlyRates(getDb(), { from: '2098-11', today: '2099-02-10', fetchImpl: fakeFetch });
    expect(rates.cdi).toEqual({ '2098-11': 0.0097, '2098-12': 0.0105, '2099-01': 0.0112 });
    expect(rates.ipca['2099-01']).toBe(0.0016);
    expect(calls).toBe(2);

    await loadMonthlyRates(getDb(), { from: '2098-11', today: '2099-02-10', fetchImpl: fakeFetch });
    expect(calls).toBe(2);
  });

  it('lembretes: um por tipo e mês, e aparelho que saiu é removido', async () => {
    const subscription = (endpoint: string) => ({ endpoint, p256dh: 'chave', auth: 'segredo', userAgent: null });
    await savePushSubscription(getDb(), planId, subscription('https://push.exemplo.com/a'));
    await savePushSubscription(getDb(), planId, subscription('https://push.exemplo.com/a'));
    await savePushSubscription(getDb(), planId, subscription('https://push.exemplo.com/b'));
    expect(await countPushSubscriptions(getDb(), planId)).toBe(2);

    // 30/04/2027: o salário do dia 30 conta para maio (virada no 25), que ainda não foi registrado.
    const sent: string[] = [];
    const ok = await sendDueReminders(getDb(), {
      today: '2027-04-30',
      vapid: VAPID,
      onlyPlanId: planId,
      sender: async (_subscription, payload) => {
        sent.push(payload.tag);
        return 'sent';
      },
    });
    expect(ok).toEqual({ plans: 1, sent: 2, removed: 0, failed: 0 });
    expect(sent).toEqual(['payday:2027-05', 'payday:2027-05']);

    // O agendador rodou de novo no mesmo dia: nada repetido.
    const again = await sendDueReminders(getDb(), { today: '2027-04-30', vapid: VAPID, onlyPlanId: planId, sender: async () => 'sent' });
    expect(again.sent).toBe(0);

    // 30/05: os dois aparelhos saíram; o lembrete de junho não fica marcado como enviado.
    const gone = await sendDueReminders(getDb(), { today: '2027-05-30', vapid: VAPID, onlyPlanId: planId, sender: async () => 'gone' });
    expect(gone).toMatchObject({ sent: 0, removed: 2 });
    expect(await countPushSubscriptions(getDb(), planId)).toBe(0);
    const deliveries = await getDb()
      .select({ month: reminderDeliveries.referenceMonth })
      .from(reminderDeliveries)
      .where(eq(reminderDeliveries.planId, planId));
    expect(deliveries.map((row) => row.month)).toEqual(['2027-05-01']);
    expect(await claimDelivery(getDb(), planId, 'payday', '2027-06')).toBe(true);
  });
});
