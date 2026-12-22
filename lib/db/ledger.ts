import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { emptyMonthToDate } from '../engine/allocate';
import { annualCycle } from '../engine/calendar';
import type { MonthToDate, PortfolioContribution, YearMonth } from '../engine/types';
import type { DbOrTx } from './client';
import { dateToYearMonth, emptyBalances, type Balances, type Ledger, yearMonthToDate } from './mappers';
import { applyReconciliation, loadReconciliation } from './reconciliation';
import { allocations, incomes } from './schema';

/**
 * Saldos derivados das transferências (allocations), mais o offset dos saldos informados
 * pela pessoa (rendimento e o que mudou fora do app). O que foi dividido continua sendo a
 * fonte da verdade; o saldo informado só corrige a diferença.
 */
export async function loadLedger(db: DbOrTx, planId: string): Promise<Ledger> {
  const [totals, portfolioRows, reconciliation] = await Promise.all([
    db
      .select({
        destination: allocations.destination,
        goalId: allocations.goalId,
        slot: allocations.portfolioSlot,
        status: allocations.status,
        amount: sql<string>`sum(${allocations.amount})`,
        quantity: sql<string | null>`sum(${allocations.portfolioQuantity})`,
      })
      .from(allocations)
      .where(eq(allocations.planId, planId))
      .groupBy(allocations.destination, allocations.goalId, allocations.portfolioSlot, allocations.status),
    db
      .select({
        month: incomes.referenceMonth,
        slot: allocations.portfolioSlot,
        amount: allocations.amount,
        spent: allocations.portfolioSpend,
      })
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(and(eq(allocations.planId, planId), eq(allocations.destination, 'portfolio')))
      .orderBy(asc(incomes.referenceMonth), asc(incomes.createdAt), asc(allocations.position)),
    loadReconciliation(db, planId),
  ]);

  const committed = emptyBalances();
  const done = emptyBalances();

  for (const row of totals) {
    const amount = Number(row.amount);
    const quantity = Number(row.quantity ?? 0);
    const targets: Balances[] = row.status === 'done' ? [committed, done] : [committed];
    for (const balances of targets) {
      switch (row.destination) {
        case 'goal':
          if (row.goalId) balances.goals[row.goalId] = (balances.goals[row.goalId] ?? 0) + amount;
          break;
        case 'emergency_fund':
          balances.emergency += amount;
          break;
        case 'loan_amortization':
          balances.loanAmortized += amount;
          break;
        case 'portfolio':
          if (row.slot) balances.portfolioQuantity[row.slot] = (balances.portfolioQuantity[row.slot] ?? 0) + quantity;
          break;
        default:
          break;
      }
    }
  }

  const portfolioHistory: PortfolioContribution[] = portfolioRows
    .filter((row) => row.slot !== null)
    .map((row) => ({
      month: dateToYearMonth(row.month),
      slot: row.slot!,
      amount: row.amount,
      spent: row.spent ?? 0,
    }));

  // Saldo real: o offset dos saldos informados vale para o comprometido e para o feito.
  applyReconciliation(committed, reconciliation);
  applyReconciliation(done, reconciliation);

  return { committed, done, portfolioHistory, reconciliation };
}

/**
 * Quanto das cotas do mês já foi preenchido por salários (renda extra não conta) e, para
 * cada conta anual, quanto já foi juntado no ciclo dela antes deste mês.
 */
export async function loadMonthToDate(
  db: DbOrTx,
  planId: string,
  referenceMonth: YearMonth,
  annualRules: ReadonlyArray<{ id: string; dueMonth: number }> = [],
): Promise<MonthToDate> {
  const [rows, annualSaved] = await Promise.all([
    loadMonthRows(db, planId, referenceMonth),
    loadAnnualSaved(db, planId, referenceMonth, annualRules),
  ]);

  const monthToDate: MonthToDate = { ...emptyMonthToDate(referenceMonth), annualSaved };
  for (const row of rows) {
    const amount = Number(row.amount);
    if (row.ruleId) monthToDate.byRule[row.ruleId] = (monthToDate.byRule[row.ruleId] ?? 0) + amount;
    if (row.destination === 'loan_installment') monthToDate.loanInstallment += amount;
    if (row.destination === 'loan_costs') monthToDate.loanCosts += amount;
  }
  return monthToDate;
}

/** Soma por conta anual das transferências (pendentes + feitas) do ciclo atual, antes do mês. */
async function loadAnnualSaved(
  db: DbOrTx,
  planId: string,
  referenceMonth: YearMonth,
  annualRules: ReadonlyArray<{ id: string; dueMonth: number }>,
): Promise<Record<string, number>> {
  if (annualRules.length === 0) return {};
  const cycles = new Map(annualRules.map((rule) => [rule.id, annualCycle(referenceMonth, rule.dueMonth)]));
  const earliest = [...cycles.values()].map((cycle) => cycle.start).sort()[0]!;

  const rows = await db
    .select({
      ruleId: allocations.ruleId,
      month: incomes.referenceMonth,
      amount: sql<string>`sum(${allocations.amount})`,
    })
    .from(allocations)
    .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
    .where(
      and(
        eq(allocations.planId, planId),
        inArray(allocations.ruleId, [...cycles.keys()]),
        gte(incomes.referenceMonth, yearMonthToDate(earliest)),
        lt(incomes.referenceMonth, yearMonthToDate(referenceMonth)),
      ),
    )
    .groupBy(allocations.ruleId, incomes.referenceMonth);

  const saved: Record<string, number> = {};
  for (const row of rows) {
    const cycle = row.ruleId ? cycles.get(row.ruleId) : undefined;
    if (!row.ruleId || !cycle || dateToYearMonth(row.month) < cycle.start) continue;
    saved[row.ruleId] = (saved[row.ruleId] ?? 0) + Number(row.amount);
  }
  return saved;
}

function loadMonthRows(db: DbOrTx, planId: string, referenceMonth: YearMonth) {
  return db
    .select({
      ruleId: allocations.ruleId,
      destination: allocations.destination,
      amount: sql<string>`sum(${allocations.amount})`,
    })
    .from(allocations)
    .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
    .where(
      and(
        eq(allocations.planId, planId),
        eq(incomes.referenceMonth, yearMonthToDate(referenceMonth)),
        eq(incomes.kind, 'salary'),
      ),
    )
    .groupBy(allocations.ruleId, allocations.destination);
}
