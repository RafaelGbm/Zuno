import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { type BalanceReport, type Movement, reportOffsets, type ReportOffset } from '../engine/reconcile';
import type { PortfolioSlot } from '../engine/types';
import type { DbOrTx } from './client';
import type { Balances } from './mappers';
import { allocations, balanceReports, goals, plans, portfolioPositions } from './schema';

/*
 * Saldo real (Fase 3): lê os saldos informados e as transferências feitas (com a data em
 * que foram marcadas) e calcula o offset de cada destino. O ledger soma esses offsets aos
 * saldos, então motor, painel e previsões passam a usar o valor de verdade.
 */

export interface TargetReconciliation {
  /** Offset em vigor (último saldo informado − saldo das transferências naquele momento). */
  offset: number;
  reports: ReportOffset[];
}

export interface Reconciliation {
  emergency: TargetReconciliation | null;
  goals: Record<string, TargetReconciliation>;
  portfolio: Partial<Record<PortfolioSlot, TargetReconciliation>>;
}

export const EMPTY_RECONCILIATION: Reconciliation = { emergency: null, goals: {}, portfolio: {} };

export type ReconciliationTarget =
  | { target: 'emergency_fund' }
  | { target: 'goal'; goalId: string }
  | { target: 'portfolio'; slot: PortfolioSlot };

export interface ReconciliationInput {
  initial: { emergency: number; goals: Record<string, number>; portfolio: Partial<Record<PortfolioSlot, number>> };
  /** Transferências feitas, com o destino e a data em que foram marcadas. */
  movements: Array<ReconciliationTarget & Movement>;
  reports: Array<ReconciliationTarget & BalanceReport>;
}

function targetKey(target: ReconciliationTarget): string {
  switch (target.target) {
    case 'emergency_fund':
      return 'emergency_fund';
    case 'goal':
      return `goal:${target.goalId}`;
    case 'portfolio':
      return `portfolio:${target.slot}`;
  }
}

/** Offsets de cada destino que tem saldo informado. Puro. */
export function buildReconciliation(input: ReconciliationInput): Reconciliation {
  const movementsByKey = new Map<string, Movement[]>();
  for (const movement of input.movements) {
    const key = targetKey(movement);
    const list = movementsByKey.get(key) ?? [];
    list.push({ at: movement.at, amount: movement.amount });
    movementsByKey.set(key, list);
  }

  const reportsByKey = new Map<string, { target: ReconciliationTarget; reports: BalanceReport[] }>();
  for (const report of input.reports) {
    const key = targetKey(report);
    const entry = reportsByKey.get(key) ?? { target: report, reports: [] };
    entry.reports.push({ at: report.at, value: report.value });
    reportsByKey.set(key, entry);
  }

  const result: Reconciliation = { emergency: null, goals: {}, portfolio: {} };
  for (const [key, { target, reports }] of reportsByKey) {
    const initial =
      target.target === 'emergency_fund'
        ? input.initial.emergency
        : target.target === 'goal'
          ? (input.initial.goals[target.goalId] ?? 0)
          : (input.initial.portfolio[target.slot] ?? 0);
    const offsets = reportOffsets(initial, movementsByKey.get(key) ?? [], reports);
    const reconciliation = { offset: offsets.at(-1)?.offset ?? 0, reports: offsets };
    if (target.target === 'emergency_fund') result.emergency = reconciliation;
    else if (target.target === 'goal') result.goals[target.goalId] = reconciliation;
    else result.portfolio[target.slot] = reconciliation;
  }
  return result;
}

function toTarget(row: { target: 'emergency_fund' | 'goal' | 'portfolio'; goalId: string | null; slot: PortfolioSlot | null }): ReconciliationTarget | null {
  if (row.target === 'emergency_fund') return { target: 'emergency_fund' };
  if (row.target === 'goal') return row.goalId ? { target: 'goal', goalId: row.goalId } : null;
  return row.slot ? { target: 'portfolio', slot: row.slot } : null;
}

/** Lê o necessário e calcula os offsets. Sem saldo informado, não consulta mais nada. */
export async function loadReconciliation(db: DbOrTx, planId: string): Promise<Reconciliation> {
  const reportRows = await db
    .select({
      target: balanceReports.target,
      goalId: balanceReports.goalId,
      slot: balanceReports.slot,
      amount: balanceReports.amount,
      quantity: balanceReports.quantity,
      reportedAt: balanceReports.reportedAt,
    })
    .from(balanceReports)
    .where(eq(balanceReports.planId, planId));
  if (reportRows.length === 0) return EMPTY_RECONCILIATION;

  const [planRows, goalRows, positionRows, movementRows] = await Promise.all([
    db.select({ initial: plans.emergencyInitialBalance }).from(plans).where(eq(plans.id, planId)),
    db.select({ id: goals.id, initial: goals.initialBalance }).from(goals).where(eq(goals.planId, planId)),
    db
      .select({ slot: portfolioPositions.slot, initial: portfolioPositions.initialQuantity })
      .from(portfolioPositions)
      .where(eq(portfolioPositions.planId, planId)),
    db
      .select({
        destination: allocations.destination,
        goalId: allocations.goalId,
        slot: allocations.portfolioSlot,
        amount: allocations.amount,
        quantity: allocations.portfolioQuantity,
        doneAt: allocations.doneAt,
      })
      .from(allocations)
      .where(
        and(
          eq(allocations.planId, planId),
          eq(allocations.status, 'done'),
          isNotNull(allocations.doneAt),
          inArray(allocations.destination, ['emergency_fund', 'goal', 'portfolio']),
        ),
      ),
  ]);

  const movements: ReconciliationInput['movements'] = [];
  for (const row of movementRows) {
    if (!row.doneAt) continue;
    const at = row.doneAt.toISOString();
    if (row.destination === 'emergency_fund') movements.push({ target: 'emergency_fund', at, amount: row.amount });
    else if (row.destination === 'goal' && row.goalId) movements.push({ target: 'goal', goalId: row.goalId, at, amount: row.amount });
    else if (row.destination === 'portfolio' && row.slot) {
      movements.push({ target: 'portfolio', slot: row.slot, at, amount: row.quantity ?? 0 });
    }
  }

  const reports: ReconciliationInput['reports'] = [];
  for (const row of reportRows) {
    const target = toTarget(row);
    const value = row.target === 'portfolio' ? row.quantity : row.amount;
    if (target && value !== null) reports.push({ ...target, at: row.reportedAt.toISOString(), value });
  }

  return buildReconciliation({
    initial: {
      emergency: planRows[0]?.initial ?? 0,
      goals: Object.fromEntries(goalRows.map((row) => [row.id, row.initial])),
      portfolio: Object.fromEntries(positionRows.map((row) => [row.slot, row.initial])),
    },
    movements,
    reports,
  });
}

/** Soma os offsets aos saldos das transferências (muta `balances`). */
export function applyReconciliation(balances: Balances, reconciliation: Reconciliation): void {
  if (reconciliation.emergency) balances.emergency += reconciliation.emergency.offset;
  for (const [goalId, target] of Object.entries(reconciliation.goals)) {
    balances.goals[goalId] = (balances.goals[goalId] ?? 0) + target.offset;
  }
  for (const [slot, target] of Object.entries(reconciliation.portfolio) as Array<[PortfolioSlot, TargetReconciliation]>) {
    balances.portfolioQuantity[slot] = (balances.portfolioQuantity[slot] ?? 0) + target.offset;
  }
}
