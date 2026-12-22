import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { loadLedger } from '../db/ledger';
import { dateToYearMonth, yearMonthToDate } from '../db/mappers';
import { loadPlanBundle } from '../db/plan-repository';
import { allocations, incomes, type PlanRow } from '../db/schema';
import { loadMonthSpending, toMonthSpending } from '../db/tracking';
import { addMonths, referenceMonthFor } from '../engine/calendar';
import type { YearMonth } from '../engine/types';
import { loadPlanMarketData } from '../market/snapshot';
import type { MarketData } from '../market/types';
import { buildDashboard, type ChecklistRow, type DashboardView } from './view';

/** Quanto o painel espera pelas APIs de mercado antes de seguir com o cache. */
const DASHBOARD_MARKET_WAIT_MS = 2_500;

const checklistColumns = {
  id: allocations.id,
  incomeId: allocations.incomeId,
  month: incomes.referenceMonth,
  destination: allocations.destination,
  label: allocations.label,
  amount: allocations.amount,
  instruction: allocations.instruction,
  reason: allocations.reason,
  status: allocations.status,
  goalId: allocations.goalId,
  portfolioSlot: allocations.portfolioSlot,
  portfolioQuantity: allocations.portfolioQuantity,
  portfolioSpend: allocations.portfolioSpend,
  portfolioPick: allocations.portfolioPick,
};

export interface LoadDashboardOptions {
  /** Mês de referência (padrão: o de hoje, pelo dia de virada do plano). */
  month?: YearMonth;
  /** Dados de mercado já carregados; sem isso, carrega (esperando no máximo 2,5 s). */
  market?: MarketData | null;
}

/** Carrega tudo que o dashboard mostra para o mês de referência. */
export async function loadDashboard(plan: PlanRow, today: string, options: LoadDashboardOptions = {}): Promise<DashboardView> {
  const db = getDb();
  const month = options.month ?? referenceMonthFor(today, plan.monthTurnDay);
  const monthDate = yearMonthToDate(month);

  const [bundle, ledger, monthIncomes, monthAllocations, pending, market] = await Promise.all([
    loadPlanBundle(db, plan),
    loadLedger(db, plan.id),
    db
      .select({ id: incomes.id, amount: incomes.amount, kind: incomes.kind, label: incomes.label, receivedOn: incomes.receivedOn })
      .from(incomes)
      .where(and(eq(incomes.planId, plan.id), eq(incomes.referenceMonth, monthDate)))
      .orderBy(asc(incomes.receivedOn), asc(incomes.createdAt)),
    db
      .select(checklistColumns)
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(and(eq(allocations.planId, plan.id), eq(incomes.referenceMonth, monthDate)))
      .orderBy(asc(incomes.createdAt), asc(allocations.position)),
    db
      .select(checklistColumns)
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(and(eq(allocations.planId, plan.id), eq(allocations.status, 'pending')))
      .orderBy(asc(incomes.referenceMonth), asc(incomes.createdAt), asc(allocations.position)),
    options.market !== undefined
      ? Promise.resolve(options.market)
      : loadPlanMarketData(db, plan.id, today, { waitMs: DASHBOARD_MARKET_WAIT_MS }),
  ]);

  const toRow = (row: (typeof pending)[number]): ChecklistRow => ({ ...row, month: dateToYearMonth(row.month) });
  const previousMonth = addMonths(month, -1);
  const previousSpending = toMonthSpending(previousMonth, await loadMonthSpending(db, bundle, previousMonth));

  return buildDashboard({
    bundle,
    ledger,
    month,
    monthIncomes,
    monthAllocations: monthAllocations.map(toRow),
    pending: pending.map(toRow),
    market,
    previousSpending,
  });
}
