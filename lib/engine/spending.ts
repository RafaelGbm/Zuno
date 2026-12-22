import type { AllocationRule, Cents, YearMonth } from './types';

/*
 * Gasto real (regra 7, "gastar bem"): para os gastos que a pessoa acompanha, ela informa o
 * total gasto no mês e o app compara com o planejado. Puro.
 */

export type ExpenseRule = Extract<AllocationRule, { kind: 'expense' }>;

/** Conta anual não entra: é dinheiro guardado para o vencimento, não gasto no mês. */
export function isTrackableExpense(rule: ExpenseRule): boolean {
  return rule.mode !== 'annual';
}

/**
 * Planejado do mês: o que a divisão do mês separou para o gasto (fixo: a cota; em %: a %
 * do que entrou). Sem divisão no mês, o fixo vale pelo valor cadastrado e o em % é zero.
 */
export function plannedSpending(rule: ExpenseRule, allocatedInMonth: Cents): Cents {
  if (allocatedInMonth > 0) return allocatedInMonth;
  return rule.mode === 'fixed' ? rule.amount : 0;
}

export interface SpendingEntry {
  ruleId: string;
  label: string;
  planned: Cents;
  actual: Cents;
}

export type SpendingStatus = 'within' | 'over';

export interface SpendingCheck extends SpendingEntry {
  status: SpendingStatus;
  /** Quanto passou do planejado (0 se não passou). */
  over: Cents;
  /** Quanto ainda cabe no planejado (0 se passou). */
  left: Cents;
}

export function checkSpending(entry: SpendingEntry): SpendingCheck {
  const over = Math.max(0, entry.actual - entry.planned);
  return {
    ...entry,
    status: over > 0 ? 'over' : 'within',
    over,
    left: Math.max(0, entry.planned - entry.actual),
  };
}

/** Gasto real de um mês (o que as dicas do mês seguinte olham). */
export interface MonthSpending {
  month: YearMonth;
  checks: SpendingCheck[];
}
