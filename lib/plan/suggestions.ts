import { monthsBetween } from '../engine/calendar';
import type { Cents, GoalKind, PortfolioSlot, YearMonth } from '../engine/types';

/*
 * Sugestões do método para pré-preencher as perguntas iniciais. Não são o plano de
 * ninguém: a pessoa troca qualquer valor. Funções puras, sem I/O.
 */

export interface PortfolioPartSuggestion {
  slot: PortfolioSlot;
  label: string;
  ticker: string;
  /** Preço de referência de uma unidade inteira. A Fase 2 troca por cotação do dia. */
  unitPrice: Cents;
  minFraction: number;
  unitLabel: 'cota' | 'título';
}

/** Carteira em 4 partes iguais (método, regra 4). */
export const PORTFOLIO_SUGGESTION: readonly PortfolioPartSuggestion[] = [
  { slot: 'cash', label: 'Caixa', ticker: 'Tesouro Selic', unitPrice: 1_900_000, minFraction: 0.01, unitLabel: 'título' },
  { slot: 'reits', label: 'FIIs', ticker: 'XFIX11', unitPrice: 1_100, minFraction: 1, unitLabel: 'cota' },
  { slot: 'equities', label: 'Ações', ticker: 'BOVA11', unitPrice: 15_000, minFraction: 1, unitLabel: 'cota' },
  { slot: 'international', label: 'Exterior', ticker: 'IVVB11', unitPrice: 42_000, minFraction: 1, unitLabel: 'cota' },
];

/** Rendimento líquido mensal estimado das metas em renda fixa (~100% do CDI, depois do IR). */
export const DEFAULT_GOAL_MONTHLY_YIELD = 0.0085;

export const DEFAULT_MONTH_TURN_DAY = 25;

/** Meses de gastos que a reserva de emergência deve cobrir. */
export const EMERGENCY_MONTHS = 6;

/**
 * Dia de virada do mês a partir do dia em que o salário costuma cair.
 * Salário no fim do mês (dia 20 em diante) conta para o mês seguinte, com 5 dias de folga
 * para quando cai adiantado. Salário no começo do mês conta para o próprio mês; a virada no
 * dia 25 faz um depósito adiantado (ex.: dia 29 em vez de dia 1) contar para o mês certo.
 */
export function turnDayForPayday(payday: number): number {
  if (!Number.isInteger(payday) || payday < 1 || payday > 31) throw new RangeError(`Dia inválido: ${payday}`);
  return payday >= 20 ? payday - 5 : DEFAULT_MONTH_TURN_DAY;
}

/** Reserva sugerida: alguns meses dos gastos do mês, arredondada para cima em centenas de reais. */
export function suggestedEmergencyTarget(monthlyExpenses: Cents): Cents {
  const raw = Math.max(0, monthlyExpenses) * EMERGENCY_MONTHS;
  return Math.ceil(raw / 10_000) * 10_000;
}

/**
 * Onde guardar o dinheiro de uma meta (método, regra 2: dinheiro com data não vai para a
 * bolsa). Prazo menor que 9 meses, sem data ou dinheiro para amortizar: liquidez diária.
 */
export function goalProductHint(goal: { kind: GoalKind; plannedEnd: YearMonth | null }, currentMonth: YearMonth): string {
  if (goal.kind === 'savings' && goal.plannedEnd !== null && monthsBetween(currentMonth, goal.plannedEnd) >= 9) {
    return 'CDB';
  }
  return 'CDB liquidez diária';
}
