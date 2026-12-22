import { addMonths, monthsBetween, parseYearMonth } from './calendar';
import type { Cents, YearMonth } from './types';

/*
 * Evolução do patrimônio mês a mês: reserva, metas e carteira. Cada mês soma o saldo de
 * antes do app, as transferências feitas até ele e o rendimento reconhecido pelos saldos
 * informados (o offset de cada destino vale do mês do saldo informado em diante).
 * A carteira entra pelo valor aportado; o valor de mercado fica na rentabilidade. Puro.
 */

export type WealthGroup = 'emergency_fund' | 'goals' | 'portfolio';

export const WEALTH_GROUPS: readonly WealthGroup[] = ['emergency_fund', 'goals', 'portfolio'];

export const WEALTH_GROUP_LABELS: Record<WealthGroup, string> = {
  emergency_fund: 'Reserva',
  goals: 'Metas',
  portfolio: 'Carteira',
};

/** Transferência feita, no mês de referência da entrada. */
export interface WealthTransfer {
  month: YearMonth;
  group: WealthGroup;
  amount: Cents;
}

/** Offset de um destino (reserva, uma meta...) a partir do mês do saldo informado. */
export interface WealthAdjustment {
  month: YearMonth;
  /** Destino do saldo informado (ex.: "reserva", id da meta): o mais recente substitui o anterior. */
  key: string;
  group: WealthGroup;
  offset: Cents;
}

export interface WealthPoint {
  month: YearMonth;
  emergency_fund: Cents;
  goals: Cents;
  portfolio: Cents;
  total: Cents;
  /** Transferências feitas desde o começo (sem o saldo de antes do app). */
  contributed: Cents;
  /** Rendimento reconhecido até o mês (soma dos offsets em vigor). */
  gained: Cents;
}

export interface WealthInput {
  /** Saldo de antes do app em cada grupo. */
  initial: Record<WealthGroup, Cents>;
  from: YearMonth;
  to: YearMonth;
  transfers: readonly WealthTransfer[];
  adjustments: readonly WealthAdjustment[];
}

/** Um ponto por mês, de `from` até `to`. Transferências anteriores a `from` entram no primeiro mês. */
export function wealthSeries(input: WealthInput): WealthPoint[] {
  const count = monthsBetween(input.from, input.to) + 1;
  if (count <= 0) return [];

  const adjustments = [...input.adjustments].sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));
  const sums: Record<WealthGroup, Cents> = { ...input.initial };
  const offsets = new Map<string, WealthAdjustment>();
  let contributed = 0;
  const points: WealthPoint[] = [];

  for (let index = 0; index < count; index += 1) {
    const month = addMonths(input.from, index);
    const isFirst = index === 0;
    for (const transfer of input.transfers) {
      if (transfer.month === month || (isFirst && transfer.month < month)) {
        sums[transfer.group] += transfer.amount;
        contributed += transfer.amount;
      }
    }
    for (const adjustment of adjustments) {
      if (adjustment.month <= month) offsets.set(adjustment.key, adjustment);
    }

    const point: WealthPoint = { month, emergency_fund: 0, goals: 0, portfolio: 0, total: 0, contributed, gained: 0 };
    for (const group of WEALTH_GROUPS) point[group] = sums[group];
    for (const adjustment of offsets.values()) {
      point[adjustment.group] += adjustment.offset;
      point.gained += adjustment.offset;
    }
    for (const group of WEALTH_GROUPS) point[group] = Math.max(0, point[group]);
    point.total = point.emergency_fund + point.goals + point.portfolio;
    points.push(point);
  }
  return points;
}

/** Quanto foi aportado (transferências feitas) num ano. */
export function contributedInYear(transfers: readonly WealthTransfer[], year: number): Cents {
  return transfers
    .filter((transfer) => parseYearMonth(transfer.month).year === year)
    .reduce((sum, transfer) => sum + transfer.amount, 0);
}
