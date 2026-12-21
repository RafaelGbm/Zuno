import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { loadLedger, loadMonthToDate } from '../db/ledger';
import { buildEngineContext, yearMonthToDate } from '../db/mappers';
import { loadPlanBundle } from '../db/plan-repository';
import { allocations, incomes, plans } from '../db/schema';
import { allocate, emergencyTarget } from '../engine/allocate';
import { buildChecklist } from '../engine/describe';
import { pickOpportunity } from '../engine/portfolio';
import { portfolioChanges, withMarketPrices } from '../market/apply';
import type { MarketData } from '../market/types';
import type { Cents, Destination, IncomeKind, YearMonth } from '../engine/types';
import { type IncomeChannel, MANUAL_CHANNEL } from './sources';

export interface RecordIncomeInput {
  amount: Cents;
  kind: IncomeKind;
  /** Nome da origem, gravado como estava no dia (ex.: "Salário completo", "Estágio"). */
  label: string;
  /** Renda cadastrada, quando a entrada é de uma só (null = todas juntas ou renda extra). */
  sourceId: string | null;
  receivedOn: string;
  referenceMonth: YearMonth;
  channel?: IncomeChannel;
}

export interface ReceivedItem {
  id: string;
  destination: Destination;
  label: string;
  amount: Cents;
  instruction: string;
  reason: string;
  status: 'pending' | 'done';
}

export interface RecordIncomeResult {
  incomeId: string;
  items: ReceivedItem[];
  notes: string[];
  completedGoals: string[];
}

/**
 * Grava uma entrada, roda o motor e salva a divisão como checklist, numa transação.
 * Ponto único de entrada de dinheiro: o botão Recebi usa hoje; WhatsApp/Open Finance depois.
 *
 * `market` (de `loadPlanMarketData`, buscado antes, fora da transação) traz as cotações do
 * dia para a carteira e a regra da oportunidade. Sem ele, valem os preços do plano.
 */
export async function recordIncome(
  db: Db,
  planId: string,
  input: RecordIncomeInput,
  market: MarketData | null = null,
): Promise<RecordIncomeResult> {
  return db.transaction(async (tx) => {
    // Trava o plano: duas entradas ao mesmo tempo não dividem o mesmo saldo duas vezes.
    const [plan] = await tx.select().from(plans).where(eq(plans.id, planId)).for('update');
    if (!plan) throw new Error('Plano não encontrado');

    const bundle = await loadPlanBundle(tx, plan);
    const annualRules = bundle.rules.flatMap((rule) => (rule.dueMonth === null ? [] : [{ id: rule.id, dueMonth: rule.dueMonth }]));
    const [ledger, monthToDate] = await Promise.all([
      loadLedger(tx, plan.id),
      loadMonthToDate(tx, plan.id, input.referenceMonth, annualRules),
    ]);
    const context = buildEngineContext(bundle, ledger, monthToDate);
    const division = allocate({ amount: input.amount, kind: input.kind }, context.plan, context.state);

    // Caixa para oportunidades: só no modo método e com a reserva completa antes desta entrada.
    const positions = withMarketPrices(context.positions, market);
    const reserveComplete = context.state.emergencyBalance >= emergencyTarget(context.plan, context.state.loan);
    const opportunity =
      context.portfolioMode === 'rebalance'
        ? pickOpportunity(portfolioChanges(positions, market), positions, reserveComplete)
        : null;

    const checklist = buildChecklist(division, {
      goals: context.plan.goals,
      portfolioHistory: context.history,
      portfolioPositions: positions,
      portfolioMode: context.portfolioMode,
      portfolioOpportunity: opportunity,
    });

    const [income] = await tx
      .insert(incomes)
      .values({
        planId: plan.id,
        amount: input.amount,
        kind: input.kind,
        label: input.label,
        sourceId: input.sourceId,
        channel: (input.channel ?? MANUAL_CHANNEL).id,
        receivedOn: input.receivedOn,
        referenceMonth: yearMonthToDate(input.referenceMonth),
      })
      .returning({ id: incomes.id });
    if (!income) throw new Error('Falha ao gravar a entrada');

    const rows = await tx
      .insert(allocations)
      .values(
        checklist.map((item, position) => ({
          incomeId: income.id,
          planId: plan.id,
          position,
          destination: item.destination,
          label: item.label,
          amount: item.amount,
          reason: item.reason,
          instruction: item.instruction,
          ruleId: item.ruleId,
          goalId: item.goalId,
          portfolioSlot: item.portfolio?.slot ?? null,
          portfolioQuantity: item.portfolio ? item.portfolio.quantity : null,
          portfolioSpend: item.portfolio ? item.portfolio.spend : null,
          portfolioPick: item.portfolio?.pick ?? null,
        })),
      )
      .returning();

    const goalNames = new Map(context.plan.goals.map((goal) => [goal.id, goal.name]));
    return {
      incomeId: income.id,
      items: rows
        .sort((a, b) => a.position - b.position)
        .map((row) => ({
          id: row.id,
          destination: row.destination,
          label: row.label,
          amount: row.amount,
          instruction: row.instruction,
          reason: row.reason,
          status: row.status,
        })),
      notes: division.notes,
      completedGoals: division.completedGoalIds.map((id) => goalNames.get(id) ?? id),
    };
  });
}
