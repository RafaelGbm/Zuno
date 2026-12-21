import { addMonths, monthsBetween } from './calendar';
import type { Cents, YearMonth } from './types';

/*
 * Ritmo das metas e da reserva: compara a previsão com a data planejada e diz quanto
 * precisaria guardar por mês para chegar a tempo. Puro.
 */

/**
 * - `done`: já bateu a meta;
 * - `on_track`: a previsão cai até a data planejada;
 * - `late`: a previsão passa da data planejada;
 * - `no_date`: sem data planejada (só a previsão);
 * - `stalled`: sem aporte, a meta nunca chega.
 */
export type PaceStatus = 'done' | 'on_track' | 'late' | 'no_date' | 'stalled';

export interface GoalPace {
  status: PaceStatus;
  /** Meses de atraso da previsão em relação à data planejada (só em `late`). */
  monthsLate: number | null;
  /**
   * Aporte mensal que faria a meta chegar na data planejada, a partir de `fromMonth`
   * (null sem data, com a data já passada ou com a meta batida).
   */
  requiredMonthly: Cents | null;
}

export interface GoalPaceInput {
  target: Cents;
  saved: Cents;
  plannedEnd: YearMonth | null;
  /** Previsão do motor (`projectTimeline`); null = impossível prever. */
  projectedMonth: YearMonth | null;
  /** Mês do próximo aporte. */
  fromMonth: YearMonth;
  /** Rendimento mensal (fração) usado nas projeções das metas. */
  monthlyRate: number;
}

/**
 * Aporte mensal para sair de `saved` e chegar a `target` em `months` aportes, com
 * rendimento composto (mesmo modelo de `projectGoal`: rende e depois recebe o aporte).
 */
export function requiredMonthlyContribution(target: Cents, saved: Cents, months: number, monthlyRate: number): Cents {
  if (months < 1) throw new RangeError('É preciso pelo menos 1 mês');
  if (saved >= target) return 0;
  if (monthlyRate <= 0) return Math.ceil((target - saved) / months);
  const growth = (1 + monthlyRate) ** months;
  const missing = target - saved * growth;
  if (missing <= 0) return 0;
  return Math.ceil((missing * monthlyRate) / (growth - 1));
}

export function goalPace(input: GoalPaceInput): GoalPace {
  const { target, saved, plannedEnd, projectedMonth, fromMonth, monthlyRate } = input;
  if (saved >= target) return { status: 'done', monthsLate: null, requiredMonthly: null };

  const monthsToDate = plannedEnd ? monthsBetween(fromMonth, plannedEnd) + 1 : 0;
  const requiredMonthly =
    plannedEnd && monthsToDate >= 1 ? requiredMonthlyContribution(target, saved, monthsToDate, monthlyRate) : null;

  if (!projectedMonth) return { status: 'stalled', monthsLate: null, requiredMonthly };
  if (!plannedEnd) return { status: 'no_date', monthsLate: null, requiredMonthly: null };

  const late = monthsBetween(plannedEnd, projectedMonth);
  return late > 0
    ? { status: 'late', monthsLate: late, requiredMonthly }
    : { status: 'on_track', monthsLate: null, requiredMonthly };
}

export interface EmergencyPace {
  status: 'done' | 'filling' | 'stalled';
  /** Quantos meses de gastos a reserva cobre hoje (null sem gastos cadastrados). */
  monthsCovered: number | null;
  /** Quantos meses de gastos a meta da reserva cobre. */
  targetMonths: number | null;
  /** Mês previsto para a reserva ficar completa (null se completa ou sem aporte). */
  projectedMonth: YearMonth | null;
}

/** Reserva em "meses de gastos cobertos" e mês previsto para completar (sem rendimento). */
export function emergencyPace(input: {
  balance: Cents;
  target: Cents;
  monthly: Cents;
  monthlyExpenses: Cents;
  fromMonth: YearMonth;
}): EmergencyPace {
  const { balance, target, monthly, monthlyExpenses, fromMonth } = input;
  const months = (value: Cents) => (monthlyExpenses > 0 ? Math.floor((value / monthlyExpenses) * 10) / 10 : null);
  const base = { monthsCovered: months(balance), targetMonths: months(target) };

  if (balance >= target) return { ...base, status: 'done', projectedMonth: null };
  if (monthly <= 0) return { ...base, status: 'stalled', projectedMonth: null };
  const needed = Math.ceil((target - balance) / monthly);
  return { ...base, status: 'filling', projectedMonth: addMonths(fromMonth, needed - 1) };
}
