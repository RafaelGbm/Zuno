import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { todayIso } from '../dates';
import { closeMonth, isContribution, type MonthClose } from '../engine/month-close';
import { checkSpending, type ExpenseRule, isTrackableExpense, type MonthSpending, plannedSpending } from '../engine/spending';
import type { MonthlyTips } from '../engine/tips';
import type { Cents, Destination, PortfolioSlot, YearMonth } from '../engine/types';
import { type WealthAdjustment, type WealthGroup, type WealthTransfer } from '../engine/wealth';
import type { DbOrTx } from './client';
import { dateToYearMonth, type PlanBundle, toAllocationRule, yearMonthToDate } from './mappers';
import type { Reconciliation } from './reconciliation';
import { allocationRules, allocations, balanceReports, expenseActuals, goals, incomes, monthlyTips, portfolioPositions } from './schema';

/*
 * Acompanhamento (Fase 3): saldos informados, gasto real, fechamento do mês, patrimônio e
 * histórico. As regras ficam no motor; aqui só se lê e grava.
 */

export class TrackingError extends Error {}

// ---------- saldo real ----------

export type BalanceReportInput =
  | { target: 'emergency_fund'; amount: Cents }
  | { target: 'goal'; goalId: string; amount: Cents }
  | { target: 'portfolio'; slot: PortfolioSlot; quantity: number };

/** Grava os saldos informados de uma vez (mesmo instante para todos). */
export async function recordBalanceReports(
  db: DbOrTx,
  planId: string,
  reports: readonly BalanceReportInput[],
  reportedAt: Date,
): Promise<void> {
  if (reports.length === 0) return;

  const goalIds = reports.flatMap((report) => (report.target === 'goal' ? [report.goalId] : []));
  if (goalIds.length > 0) {
    const found = await db
      .select({ id: goals.id })
      .from(goals)
      .where(and(eq(goals.planId, planId), inArray(goals.id, goalIds), isNull(goals.archivedAt)));
    if (found.length !== new Set(goalIds).size) throw new TrackingError('Meta não encontrada neste plano.');
  }
  const slots = reports.flatMap((report) => (report.target === 'portfolio' ? [report.slot] : []));
  if (slots.length > 0) {
    const found = await db
      .select({ slot: portfolioPositions.slot })
      .from(portfolioPositions)
      .where(and(eq(portfolioPositions.planId, planId), inArray(portfolioPositions.slot, slots)));
    if (found.length !== new Set(slots).size) throw new TrackingError('Parte da carteira não encontrada neste plano.');
  }

  await db.insert(balanceReports).values(
    reports.map((report) => ({
      planId,
      target: report.target,
      goalId: report.target === 'goal' ? report.goalId : null,
      slot: report.target === 'portfolio' ? report.slot : null,
      amount: report.target === 'portfolio' ? null : report.amount,
      quantity: report.target === 'portfolio' ? report.quantity : null,
      reportedAt,
    })),
  );
}

// ---------- gasto real ----------

/** Grava (ou apaga, com `amount` null) o total gasto no mês num gasto acompanhado. */
export async function saveExpenseActual(
  db: DbOrTx,
  planId: string,
  input: { ruleId: string; month: YearMonth; amount: Cents | null },
): Promise<void> {
  const [rule] = await db
    .select({ id: allocationRules.id, label: allocationRules.label, kind: allocationRules.kind, tracked: allocationRules.tracked })
    .from(allocationRules)
    .where(and(eq(allocationRules.id, input.ruleId), eq(allocationRules.planId, planId)));
  if (!rule || rule.kind !== 'expense' || !rule.tracked) throw new TrackingError('Esse gasto não está sendo acompanhado.');

  const referenceMonth = yearMonthToDate(input.month);
  if (input.amount === null) {
    await db
      .delete(expenseActuals)
      .where(and(eq(expenseActuals.ruleId, rule.id), eq(expenseActuals.referenceMonth, referenceMonth)));
    return;
  }
  await db
    .insert(expenseActuals)
    .values({ planId, ruleId: rule.id, label: rule.label, referenceMonth, amount: input.amount })
    .onConflictDoUpdate({
      target: [expenseActuals.ruleId, expenseActuals.referenceMonth],
      set: { amount: input.amount, label: rule.label, updatedAt: sql`now()` },
    });
}

/** Um gasto acompanhado no mês: planejado, gasto informado (null = ainda não informado). */
export interface SpendingRow {
  ruleId: string;
  label: string;
  planned: Cents;
  actual: Cents | null;
}

/** Linhas → o que as dicas olham (só os gastos com valor informado). Puro. */
export function toMonthSpending(month: YearMonth, rows: readonly SpendingRow[]): MonthSpending {
  return {
    month,
    checks: rows.flatMap((row) =>
      row.actual === null ? [] : [checkSpending({ ruleId: row.ruleId, label: row.label, planned: row.planned, actual: row.actual })],
    ),
  };
}

/** Gastos acompanhados do plano (ativos) com o planejado e o gasto informado no mês. */
export async function loadMonthSpending(db: DbOrTx, bundle: PlanBundle, month: YearMonth): Promise<SpendingRow[]> {
  const rules = bundle.rules
    .filter((row) => row.kind === 'expense' && row.tracked)
    .map((row) => toAllocationRule(row) as ExpenseRule)
    .filter(isTrackableExpense);
  if (rules.length === 0) return [];

  const ids = rules.map((rule) => rule.id);
  const monthDate = yearMonthToDate(month);
  const [allocated, actuals] = await Promise.all([
    db
      .select({ ruleId: allocations.ruleId, amount: sql<string>`sum(${allocations.amount})` })
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(and(eq(allocations.planId, bundle.plan.id), eq(incomes.referenceMonth, monthDate), inArray(allocations.ruleId, ids)))
      .groupBy(allocations.ruleId),
    db
      .select({ ruleId: expenseActuals.ruleId, amount: expenseActuals.amount })
      .from(expenseActuals)
      .where(and(eq(expenseActuals.planId, bundle.plan.id), eq(expenseActuals.referenceMonth, monthDate), inArray(expenseActuals.ruleId, ids))),
  ]);

  const allocatedBy = new Map(allocated.map((row) => [row.ruleId, Number(row.amount)]));
  const actualBy = new Map(actuals.map((row) => [row.ruleId, row.amount]));
  return rules.map((rule) => ({
    ruleId: rule.id,
    label: rule.label,
    planned: plannedSpending(rule, allocatedBy.get(rule.id) ?? 0),
    actual: actualBy.get(rule.id) ?? null,
  }));
}

// ---------- fechamento do mês ----------

export async function loadMonthClose(db: DbOrTx, planId: string, month: YearMonth, spending: readonly SpendingRow[]): Promise<MonthClose> {
  const monthDate = yearMonthToDate(month);
  const [lines, contributionRows, overdueRows] = await Promise.all([
    db
      .select({ destination: allocations.destination, amount: allocations.amount, status: allocations.status })
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(and(eq(allocations.planId, planId), eq(incomes.referenceMonth, monthDate))),
    db
      .selectDistinct({ month: incomes.referenceMonth, destination: allocations.destination })
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(and(eq(allocations.planId, planId), eq(allocations.status, 'done'))),
    db
      .select({ month: incomes.referenceMonth, amount: allocations.amount })
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(and(eq(allocations.planId, planId), eq(allocations.status, 'pending'), lt(incomes.referenceMonth, monthDate))),
  ]);

  return closeMonth({
    month,
    lines,
    contributionMonths: contributionRows.filter((row) => isContribution(row.destination)).map((row) => dateToYearMonth(row.month)),
    overdueLines: overdueRows.map((row) => ({ month: dateToYearMonth(row.month), amount: row.amount })),
    spending: toMonthSpending(month, spending).checks,
  });
}

// ---------- patrimônio ----------

function wealthGroupOf(destination: Destination): WealthGroup | null {
  switch (destination) {
    case 'emergency_fund':
      return 'emergency_fund';
    case 'goal':
      return 'goals';
    case 'portfolio':
      return 'portfolio';
    default:
      return null;
  }
}

/** Transferências feitas por mês de referência e grupo (reserva, metas, carteira). */
export async function loadWealthTransfers(db: DbOrTx, planId: string): Promise<WealthTransfer[]> {
  const rows = await db
    .select({
      month: incomes.referenceMonth,
      destination: allocations.destination,
      amount: sql<string>`sum(${allocations.amount})`,
    })
    .from(allocations)
    .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
    .where(
      and(
        eq(allocations.planId, planId),
        eq(allocations.status, 'done'),
        inArray(allocations.destination, ['emergency_fund', 'goal', 'portfolio']),
      ),
    )
    .groupBy(incomes.referenceMonth, allocations.destination);

  return rows.flatMap((row) => {
    const group = wealthGroupOf(row.destination);
    return group ? [{ month: dateToYearMonth(row.month), group, amount: Number(row.amount) }] : [];
  });
}

/**
 * Offsets dos saldos informados como ajustes do patrimônio, no mês (horário de Brasília) de
 * cada saldo informado. A carteira fica de fora: no gráfico ela entra pelo valor aportado.
 * Puro.
 */
export function wealthAdjustments(reconciliation: Reconciliation): WealthAdjustment[] {
  const adjustments: WealthAdjustment[] = [];
  const monthOf = (at: string) => dateToYearMonth(todayIso(new Date(at)));
  for (const report of reconciliation.emergency?.reports ?? []) {
    adjustments.push({ month: monthOf(report.at), key: 'emergency_fund', group: 'emergency_fund', offset: Math.round(report.offset) });
  }
  for (const [goalId, target] of Object.entries(reconciliation.goals)) {
    for (const report of target.reports) {
      adjustments.push({ month: monthOf(report.at), key: `goal:${goalId}`, group: 'goals', offset: Math.round(report.offset) });
    }
  }
  return adjustments;
}

/** Aportes da carteira (feitos) por mês: o que entrou na corretora e quanto virou compra. */
export async function loadPortfolioFlows(
  db: DbOrTx,
  planId: string,
): Promise<Array<{ month: YearMonth; amount: Cents; spent: Cents }>> {
  const rows = await db
    .select({
      month: incomes.referenceMonth,
      amount: sql<string>`sum(${allocations.amount})`,
      spent: sql<string>`coalesce(sum(${allocations.portfolioSpend}), 0)`,
    })
    .from(allocations)
    .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
    .where(and(eq(allocations.planId, planId), eq(allocations.status, 'done'), eq(allocations.destination, 'portfolio')))
    .groupBy(incomes.referenceMonth)
    .orderBy(asc(incomes.referenceMonth));
  return rows.map((row) => ({ month: dateToYearMonth(row.month), amount: Number(row.amount), spent: Number(row.spent) }));
}

/** Primeiro mês com entrada (null = nenhuma entrada ainda). */
export async function loadFirstIncomeMonth(db: DbOrTx, planId: string): Promise<YearMonth | null> {
  const [row] = await db
    .select({ month: sql<string | null>`min(${incomes.referenceMonth})` })
    .from(incomes)
    .where(eq(incomes.planId, planId));
  return row?.month ? dateToYearMonth(row.month) : null;
}

// ---------- histórico ----------

export interface HistoryMonth {
  month: YearMonth;
  income: Cents;
  incomeCount: number;
  planned: Cents;
  done: Cents;
  pendingCount: number;
  /** Resumo das últimas dicas gravadas no mês (null = sem dicas). */
  tipsSummary: string | null;
}

/** Meses com entrada, do mais recente para o mais antigo. */
export async function loadHistory(db: DbOrTx, planId: string): Promise<HistoryMonth[]> {
  const [incomeRows, allocationRows, tipRows] = await Promise.all([
    db
      .select({ month: incomes.referenceMonth, total: sql<string>`sum(${incomes.amount})`, count: sql<number>`count(*)::int` })
      .from(incomes)
      .where(eq(incomes.planId, planId))
      .groupBy(incomes.referenceMonth),
    db
      .select({
        month: incomes.referenceMonth,
        status: allocations.status,
        total: sql<string>`sum(${allocations.amount})`,
        count: sql<number>`count(*)::int`,
      })
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(eq(allocations.planId, planId))
      .groupBy(incomes.referenceMonth, allocations.status),
    db
      .selectDistinctOn([monthlyTips.referenceMonth], { month: monthlyTips.referenceMonth, summary: monthlyTips.summary })
      .from(monthlyTips)
      .where(eq(monthlyTips.planId, planId))
      .orderBy(monthlyTips.referenceMonth, desc(monthlyTips.createdAt)),
  ]);

  const tipsBy = new Map(tipRows.map((row) => [row.month, row.summary]));
  return incomeRows
    .map((row): HistoryMonth => {
      const lines = allocationRows.filter((line) => line.month === row.month);
      const sum = (status?: 'done' | 'pending') =>
        lines.filter((line) => !status || line.status === status).reduce((total, line) => total + Number(line.total), 0);
      return {
        month: dateToYearMonth(row.month),
        income: Number(row.total),
        incomeCount: row.count,
        planned: sum(),
        done: sum('done'),
        pendingCount: lines.filter((line) => line.status === 'pending').reduce((total, line) => total + line.count, 0),
        tipsSummary: tipsBy.get(row.month) ?? null,
      };
    })
    .sort((a, b) => (a.month < b.month ? 1 : -1));
}

/** Últimas dicas gravadas no mês (como estavam depois da última entrada). */
export async function loadSavedTips(db: DbOrTx, planId: string, month: YearMonth): Promise<{ tips: MonthlyTips; createdAt: Date } | null> {
  const [row] = await db
    .select({ tips: monthlyTips.tips, createdAt: monthlyTips.createdAt })
    .from(monthlyTips)
    .where(and(eq(monthlyTips.planId, planId), eq(monthlyTips.referenceMonth, yearMonthToDate(month))))
    .orderBy(desc(monthlyTips.createdAt))
    .limit(1);
  return row ? { tips: row.tips as MonthlyTips, createdAt: row.createdAt } : null;
}
