import type { YearMonth } from './types';

const YEAR_MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const ISO_DATE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function parseYearMonth(ym: YearMonth): { year: number; month: number } {
  const match = YEAR_MONTH.exec(ym);
  if (!match) throw new RangeError(`Mês inválido: "${ym}" (use YYYY-MM)`);
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function toYearMonth(year: number, month: number): YearMonth {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function addMonths(ym: YearMonth, count: number): YearMonth {
  const { year, month } = parseYearMonth(ym);
  const index = year * 12 + (month - 1) + count;
  return toYearMonth(Math.floor(index / 12), (index % 12) + 1);
}

/** Quantos meses de `from` até `to` (positivo se `to` vem depois). */
export function monthsBetween(from: YearMonth, to: YearMonth): number {
  const a = parseYearMonth(from);
  const b = parseYearMonth(to);
  return b.year * 12 + b.month - (a.year * 12 + a.month);
}

export interface AnnualCycle {
  /** Primeiro mês do ciclo (o mês seguinte ao vencimento anterior). */
  start: YearMonth;
  /** Mês do vencimento: o valor inteiro precisa estar juntado até aqui. */
  due: YearMonth;
  /** Meses de aporte que faltam contando o atual (de 1 a 12). */
  monthsLeft: number;
}

/**
 * Ciclo de uma conta anual que vence todo ano no mês `dueMonth` (1 a 12): os 12 meses
 * que terminam no próximo vencimento, contando o mês atual. No mês do vencimento, o
 * ciclo ainda é o que vence nele.
 */
export function annualCycle(month: YearMonth, dueMonth: number): AnnualCycle {
  if (!Number.isInteger(dueMonth) || dueMonth < 1 || dueMonth > 12) {
    throw new RangeError(`Mês de vencimento inválido: ${dueMonth}`);
  }
  const { year, month: current } = parseYearMonth(month);
  const due = toYearMonth(current <= dueMonth ? year : year + 1, dueMonth);
  return { start: addMonths(due, -11), due, monthsLeft: monthsBetween(month, due) + 1 };
}

/**
 * Mês de referência de uma entrada. A partir do dia de virada, a entrada conta
 * para o mês seguinte (ex.: salário que cai em 30/01 conta para fevereiro).
 */
export function referenceMonthFor(isoDate: string, turnDay: number): YearMonth {
  const match = ISO_DATE.exec(isoDate);
  if (!match) throw new RangeError(`Data inválida: "${isoDate}" (use YYYY-MM-DD)`);
  if (!Number.isInteger(turnDay) || turnDay < 1 || turnDay > 31) {
    throw new RangeError(`Dia de virada inválido: ${turnDay}`);
  }
  const ym = toYearMonth(Number(match[1]), Number(match[2]));
  return Number(match[3]) >= turnDay ? addMonths(ym, 1) : ym;
}
