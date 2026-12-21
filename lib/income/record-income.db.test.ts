/**
 * Teste de integração contra o Postgres do Supabase local.
 * Roda com `npm run test:db` (lê .env.local). No `npm test` comum, é pulado.
 * Cria um usuário temporário, configura o plano de exemplo e apaga tudo no final.
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '../db/client';
import { loadLedger } from '../db/ledger';
import { toPlanDraft } from '../db/mappers';
import { createEmptyPlan, loadPlanBundle, savePlanDraft } from '../db/plan-repository';
import { allocationRules, allocations, monthlyTips, plans } from '../db/schema';
import { saveMonthlyTips } from '../dashboard/tips-history';
import { buildDashboard } from '../dashboard/view';
import type { PlanDraft } from '../plan/draft';
import { EXAMPLE_PLAN } from '../plan/example-plan';
import { recordIncome, type RecordIncomeInput, type RecordIncomeResult } from './record-income';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL);

const byLabel = (result: RecordIncomeResult) =>
  result.items.reduce<Record<string, number>>((acc, item) => {
    acc[item.label] = (acc[item.label] ?? 0) + item.amount;
    return acc;
  }, {});
const plain = (text: string) => text.replace(/\s/g, ' ');

const salary = (amount: number, receivedOn: string, referenceMonth: string, label = 'Salário completo'): RecordIncomeInput => ({
  amount,
  kind: 'salary',
  label,
  sourceId: null,
  receivedOn,
  referenceMonth,
});

/** Tira os ids para comparar com o plano de exemplo. */
function withoutIds(draft: PlanDraft): PlanDraft {
  const strip = <T extends { id?: string }>(item: T): T => {
    const copy = { ...item };
    delete copy.id;
    return copy;
  };
  return {
    ...draft,
    incomeSources: draft.incomeSources.map(strip),
    expenses: draft.expenses.map(strip),
    goals: draft.goals.map(strip),
  };
}

describe.skipIf(!enabled)('plano e entradas (banco local)', () => {
  const admin = enabled
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
  let userId = '';
  let planId = '';

  const currentDraft = async (): Promise<PlanDraft> => {
    const db = getDb();
    const [plan] = await db.select().from(plans).where(eq(plans.id, planId));
    return toPlanDraft(await loadPlanBundle(db, plan!), await loadLedger(db, planId));
  };

  beforeAll(async () => {
    const { data, error } = await admin!.auth.admin.createUser({
      email: `teste-${randomUUID()}@zuno.local`,
      password: randomUUID(),
      email_confirm: true,
    });
    if (error || !data.user) throw error ?? new Error('Falha ao criar usuário de teste');
    userId = data.user.id;
    planId = (await createEmptyPlan(getDb(), userId)).id;
  });

  afterAll(async () => {
    if (userId) await admin!.auth.admin.deleteUser(userId); // apaga o plano em cascata
    await closeDb();
  });

  it('plano novo começa vazio e sem configuração', async () => {
    const [plan] = await getDb().select().from(plans).where(eq(plans.id, planId));
    expect(plan?.onboardedAt).toBeNull();
  });

  it('salva as respostas das perguntas iniciais e marca o plano como configurado', async () => {
    expect(await savePlanDraft(getDb(), planId, EXAMPLE_PLAN, '2027-01-01')).toEqual({ ok: true });

    const [plan] = await getDb().select().from(plans).where(eq(plans.id, planId));
    expect(plan?.onboardedAt).toBeInstanceOf(Date);
    expect(withoutIds(await currentDraft())).toEqual(EXAMPLE_PLAN);
  });

  it('R$ 5.000 de salário gera a divisão do plano e grava o checklist', async () => {
    const result = await recordIncome(getDb(), planId, salary(500_000, '2027-01-05', '2027-01'));

    expect(byLabel(result)).toEqual({
      Dízimo: 50_000,
      'Custos do dia a dia': 15_000,
      Lazer: 30_000,
      'Reserva de emergência': 35_000,
      'Carteira de longo prazo': 20_000,
      'Home studio': 350_000,
    });
    expect(result.items.every((item) => item.status === 'pending')).toBe(true);
    expect(result.items.map((item) => plain(item.instruction))).toContain(
      'Transferir R$ 3.500 para CDB liquidez diária da meta Home studio',
    );
    expect(result.items.find((item) => item.destination === 'portfolio')?.instruction).toContain('Tesouro Selic');
  });

  it('renda extra de R$ 1.000 no mesmo mês: dízimo de R$ 100 e R$ 900 para a meta da vez', async () => {
    const result = await recordIncome(getDb(), planId, {
      amount: 100_000,
      kind: 'extra',
      label: 'Renda extra',
      sourceId: null,
      receivedOn: '2027-01-12',
      referenceMonth: '2027-01',
    });
    expect(byLabel(result)).toEqual({ Dízimo: 10_000, 'Home studio': 90_000 });
  });

  it('salário dividido em dois dias; a meta é concluída e a sobra vai para a próxima', async () => {
    // Studio tem R$ 4.400 comprometidos. Faltam R$ 3.100.
    const pj = await recordIncome(getDb(), planId, salary(350_000, '2027-01-30', '2027-02', 'PJ'));
    expect(byLabel(pj)['Home studio']).toBe(215_000);

    const internship = await recordIncome(getDb(), planId, salary(150_000, '2027-02-05', '2027-02', 'Estágio'));
    expect(byLabel(internship)).toEqual({ Dízimo: 15_000, 'Home studio': 95_000, 'Entrada do carro': 40_000 });
    expect(internship.completedGoals).toEqual(['Home studio']);
    // Segundo aporte da carteira vai para a próxima parte do rodízio.
    expect(pj.items.find((item) => item.destination === 'portfolio')?.instruction).toContain('XFIX11');
  });

  it('o dashboard troca a meta da vez depois que a meta anterior fecha', async () => {
    const db = getDb();
    const [plan] = await db.select().from(plans).where(eq(plans.id, planId));
    const view = buildDashboard({
      bundle: await loadPlanBundle(db, plan!),
      ledger: await loadLedger(db, planId),
      month: '2027-02',
      monthIncomes: [],
      monthAllocations: [],
      pending: [],
      market: null,
    });
    expect(view.currentGoal?.name).toBe('Entrada do carro');
    expect(view.currentGoal?.pending).toBe(40_000);
    expect(view.timeline.map((entry) => entry.status)).toEqual(['done', 'current', 'upcoming']);
    expect(view.incomeSources.map((source) => source.name)).toEqual(['PJ', 'Estágio']);
  });

  it('marcar como feito move o valor de "a transferir" para "juntado"', async () => {
    const db = getDb();
    await db
      .update(allocations)
      .set({ status: 'done', doneAt: new Date() })
      .where(and(eq(allocations.planId, planId), eq(allocations.destination, 'emergency_fund')));
    const ledger = await loadLedger(db, planId);
    expect(ledger.done.emergency).toBe(70_000);
    expect(ledger.committed.emergency).toBe(70_000);
  });

  it('duas entradas ao mesmo tempo não preenchem as cotas do mês duas vezes', async () => {
    const input = salary(500_000, '2027-03-05', '2027-03');
    const [first, second] = await Promise.all([
      recordIncome(getDb(), planId, input),
      recordIncome(getDb(), planId, input),
    ]);
    const lazer = [first, second].map((result) => byLabel(result)['Lazer'] ?? 0).sort();
    expect(lazer).toEqual([0, 30_000]);
  });

  it('editar o plano: dízimo para 5%, renomear e tirar um gasto (fica arquivado)', async () => {
    const draft = await currentDraft();
    const [tithe, living] = draft.expenses;
    draft.expenses = [
      { ...tithe!, mode: 'percent', percentBp: 500 } as PlanDraft['expenses'][number],
      { ...living!, name: 'Mercado' },
    ];
    expect(await savePlanDraft(getDb(), planId, draft, '2027-04-01')).toEqual({ ok: true });

    const result = await recordIncome(getDb(), planId, salary(500_000, '2027-04-05', '2027-04'));
    expect(byLabel(result)).toMatchObject({ Dízimo: 25_000, Mercado: 15_000 });
    expect(byLabel(result)['Lazer']).toBeUndefined();

    const archived = await getDb()
      .select({ label: allocationRules.label })
      .from(allocationRules)
      .where(and(eq(allocationRules.planId, planId), eq(allocationRules.label, 'Lazer')));
    expect(archived).toHaveLength(1);
  });

  it('não deixa tirar uma meta que tem dinheiro do app e ainda não foi concluída', async () => {
    const draft = await currentDraft();
    draft.goals = draft.goals.filter((goal) => goal.name !== 'Entrada do carro');
    const result = await savePlanDraft(getDb(), planId, draft, '2027-04-01');
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : plain(result.error)).toContain('A meta "Entrada do carro" tem R$');
  });

  it('meta concluída pode sair da lista', async () => {
    const draft = await currentDraft();
    draft.goals = draft.goals.filter((goal) => goal.name !== 'Home studio');
    expect(await savePlanDraft(getDb(), planId, draft, '2027-04-01')).toEqual({ ok: true });
    expect((await currentDraft()).goals.map((goal) => goal.name)).toEqual(['Entrada do carro', 'Quitação do carro']);
  });

  it('recusa rascunho com id de outra lista (plano mudou em outra aba)', async () => {
    const draft = await currentDraft();
    draft.expenses.push({ id: randomUUID(), name: 'Fantasma', mode: 'fixed', amount: 100 });
    const result = await savePlanDraft(getDb(), planId, draft, '2027-04-01');
    expect(result).toEqual({ ok: false, error: 'O plano mudou em outra aba. Recarregue a página e tente de novo.' });
  });

  it('carteira dividida: o Recebi gera um item por parte da carteira', async () => {
    const draft = await currentDraft();
    draft.portfolio.mode = 'split';
    expect(await savePlanDraft(getDb(), planId, draft, '2027-05-01')).toEqual({ ok: true });
    expect((await currentDraft()).portfolio.mode).toBe('split');

    const result = await recordIncome(getDb(), planId, salary(500_000, '2027-05-05', '2027-05'));
    const portfolio = result.items.filter((item) => item.destination === 'portfolio');
    expect(portfolio.map((item) => [item.label, item.amount])).toEqual([
      ['Carteira · Caixa', 5_000],
      ['Carteira · FIIs', 5_000],
      ['Carteira · Ações', 5_000],
      ['Carteira · Exterior', 5_000],
    ]);
    expect(result.items.reduce((sum, item) => sum + item.amount, 0)).toBe(500_000);

    const slots = await getDb()
      .select({ slot: allocations.portfolioSlot })
      .from(allocations)
      .where(and(eq(allocations.incomeId, result.incomeId), eq(allocations.destination, 'portfolio')));
    expect(slots.map((row) => row.slot).sort()).toEqual(['cash', 'equities', 'international', 'reits']);
  });
  it('conta anual: junta o que falta até o vencimento e lembra do que já juntou no ciclo', async () => {
    const draft = await currentDraft();
    draft.expenses.push({ name: 'IPVA', mode: 'annual', annualAmount: 240_000, dueMonth: 8 });
    expect(await savePlanDraft(getDb(), planId, draft, '2027-06-01')).toEqual({ ok: true });
    expect((await currentDraft()).expenses.at(-1)).toMatchObject({ name: 'IPVA', mode: 'annual', annualAmount: 240_000, dueMonth: 8 });

    // Junho, vence em agosto: 3 meses para juntar R$ 2.400.
    const june = await recordIncome(getDb(), planId, salary(500_000, '2027-06-05', '2027-06'));
    expect(byLabel(june).IPVA).toBe(80_000);

    // Julho: já tem R$ 800 no ciclo, faltam R$ 1.600 em 2 meses. Renda extra não junta.
    const july = await recordIncome(getDb(), planId, salary(500_000, '2027-07-05', '2027-07'));
    expect(byLabel(july).IPVA).toBe(80_000);
    const extra = await recordIncome(getDb(), planId, { ...salary(50_000, '2027-07-10', '2027-07', 'Renda extra'), kind: 'extra' });
    expect(byLabel(extra).IPVA).toBeUndefined();

    // Setembro: depois do vencimento, começa o ciclo de 2028 (12 meses).
    const september = await recordIncome(getDb(), planId, salary(500_000, '2027-09-05', '2027-09'));
    expect(byLabel(september).IPVA).toBe(20_000);
  });

  it('grava por que a carteira escolheu cada parte', async () => {
    const result = await recordIncome(getDb(), planId, salary(500_000, '2027-10-05', '2027-10'));
    const picks = await getDb()
      .select({ pick: allocations.portfolioPick })
      .from(allocations)
      .where(and(eq(allocations.incomeId, result.incomeId), eq(allocations.destination, 'portfolio')));
    expect(picks.length).toBeGreaterThan(0);
    expect(picks.every((row) => row.pick === 'split')).toBe(true);
  });

  it('guarda as dicas do mês de cada entrada', async () => {
    const [plan] = await getDb().select().from(plans).where(eq(plans.id, planId));
    const result = await recordIncome(getDb(), planId, salary(500_000, '2027-11-05', '2027-11'));
    await saveMonthlyTips({ plan: plan!, today: '2027-11-05', incomeId: result.incomeId, month: '2027-11', market: null });

    const [saved] = await getDb().select().from(monthlyTips).where(eq(monthlyTips.incomeId, result.incomeId));
    expect(saved?.referenceMonth).toBe('2027-11-01');
    expect(saved?.summary).toMatch(/dicas?:/);
    expect(saved?.snapshotDate).toBeNull();
  });
});
