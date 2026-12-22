import { addMonths, monthsBetween } from './calendar';
import type { Cents, YearMonth } from './types';

/*
 * Rentabilidade da carteira contra CDI e IPCA: "se cada aporte tivesse rendido o CDI
 * (ou só acompanhado a inflação), quanto valeria hoje?". Puro: as taxas mensais entram
 * por parâmetro (fração: 0.0098 = 0,98% no mês).
 */

/** Dinheiro que entrou na carteira (no começo do mês). */
export interface CashFlow {
  month: YearMonth;
  amount: Cents;
}

/** Taxa de cada mês. Mês sem taxa usa a do último mês conhecido antes dele (ou a primeira conhecida). */
export type MonthlyRates = Readonly<Record<YearMonth, number>>;

/**
 * Quanto os aportes valeriam no começo de `until` rendendo as taxas mensais: cada aporte
 * rende do mês dele até o mês anterior a `until` (o mês corrente ainda não fechou).
 * null sem nenhuma taxa conhecida até lá.
 */
export function compoundFlows(flows: readonly CashFlow[], rates: MonthlyRates, until: YearMonth): Cents | null {
  if (flows.length === 0) return 0;
  const first = flows.reduce((min, flow) => (flow.month < min ? flow.month : min), flows[0]!.month);
  const known = Object.keys(rates)
    .filter((month) => month < until)
    .sort();
  if (known.length === 0) return null;

  // Fator acumulado do começo de cada mês até `until`, calculado de trás para a frente.
  const span = Math.max(0, monthsBetween(first, until));
  const rateOf = (month: YearMonth): number => {
    const direct = rates[month];
    if (direct !== undefined) return direct;
    const previous = known.filter((candidate) => candidate < month).at(-1);
    return previous !== undefined ? (rates[previous] ?? 0) : (rates[known[0]!] ?? 0);
  };
  const growth = new Map<YearMonth, number>();
  let factor = 1;
  for (let offset = span - 1; offset >= 0; offset -= 1) {
    const month = addMonths(first, offset);
    factor *= 1 + rateOf(month);
    growth.set(month, factor);
  }

  const total = flows.reduce((sum, flow) => sum + flow.amount * (flow.month < until ? (growth.get(flow.month) ?? 1) : 1), 0);
  return Math.round(total);
}

export interface PortfolioPerformance {
  /** Total que entrou na carteira (valor inicial + aportes). */
  invested: Cents;
  /** Quanto ela vale hoje (cotas a preço de hoje + dinheiro parado na corretora). */
  value: Cents;
  /** value − invested. */
  gain: Cents;
  /** gain / invested (0 sem aporte). */
  gainShare: number;
  /** Quanto valeria se tudo tivesse rendido o CDI (null sem taxas). */
  cdiValue: Cents | null;
  /** Quanto valeria só corrigido pela inflação (null sem taxas). */
  ipcaValue: Cents | null;
}

export interface PerformanceInput {
  flows: readonly CashFlow[];
  value: Cents;
  cdi: MonthlyRates;
  ipca: MonthlyRates;
  /** Mês corrente. */
  until: YearMonth;
}

export function portfolioPerformance(input: PerformanceInput): PortfolioPerformance {
  const invested = input.flows.reduce((sum, flow) => sum + flow.amount, 0);
  const gain = input.value - invested;
  return {
    invested,
    value: input.value,
    gain,
    gainShare: invested > 0 ? gain / invested : 0,
    cdiValue: compoundFlows(input.flows, input.cdi, input.until),
    ipcaValue: compoundFlows(input.flows, input.ipca, input.until),
  };
}
