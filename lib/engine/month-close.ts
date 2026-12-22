import { addMonths } from './calendar';
import type { SpendingCheck } from './spending';
import type { Cents, Destination, YearMonth } from './types';

/*
 * Fechamento do mês: quanto do plano foi feito, para onde foi o dinheiro, a sequência de
 * meses com aporte (disciplina) e o que ficou pendente de meses anteriores. Puro.
 */

/** Grupos do fechamento: o que foi gasto e o que foi guardado. */
export type CloseGroup = 'expenses' | 'emergency_fund' | 'goals' | 'portfolio' | 'loan';

export const CLOSE_GROUP_LABELS: Record<CloseGroup, string> = {
  expenses: 'Gastos',
  emergency_fund: 'Reserva',
  goals: 'Metas',
  portfolio: 'Carteira',
  loan: 'Financiamento',
};

const CLOSE_GROUP_ORDER: readonly CloseGroup[] = ['expenses', 'emergency_fund', 'goals', 'portfolio', 'loan'];

export function closeGroupOf(destination: Destination): CloseGroup {
  switch (destination) {
    case 'expense':
      return 'expenses';
    case 'emergency_fund':
      return 'emergency_fund';
    case 'goal':
      return 'goals';
    case 'portfolio':
      return 'portfolio';
    case 'loan_installment':
    case 'loan_costs':
    case 'loan_amortization':
      return 'loan';
  }
}

/** Destinos que contam como aporte (dinheiro guardado ou dívida abatida além da parcela). */
export function isContribution(destination: Destination): boolean {
  return (
    destination === 'emergency_fund' ||
    destination === 'goal' ||
    destination === 'portfolio' ||
    destination === 'loan_amortization'
  );
}

export interface CloseLine {
  destination: Destination;
  amount: Cents;
  status: 'pending' | 'done';
}

export interface CloseGroupSummary {
  group: CloseGroup;
  planned: Cents;
  done: Cents;
}

/**
 * - `no_income`: nada entrou no mês;
 * - `done`: tudo do checklist foi feito;
 * - `partial`: parte foi feita;
 * - `pending`: nada foi feito ainda.
 */
export type CloseStatus = 'no_income' | 'done' | 'partial' | 'pending';

export interface Streak {
  /** Meses seguidos com aporte. */
  months: number;
  /** Se o mês do fechamento já entrou na conta (senão, a sequência vem até o mês anterior). */
  includesMonth: boolean;
}

export interface OverdueMonth {
  month: YearMonth;
  count: number;
  amount: Cents;
}

export interface MonthClose {
  month: YearMonth;
  status: CloseStatus;
  planned: Cents;
  done: Cents;
  /** done / planned (0 sem entrada). */
  doneShare: number;
  groups: CloseGroupSummary[];
  /** Aportes feitos no mês (reserva, metas, carteira, amortização). */
  contributed: Cents;
  streak: Streak;
  /** Pendências de meses anteriores, do mais antigo para o mais recente. */
  overdue: OverdueMonth[];
  spending: SpendingCheck[];
}

/**
 * Meses seguidos com aporte feito até `month`. O mês ainda pode estar em aberto: se ele
 * não teve aporte, a sequência conta a partir do mês anterior.
 */
export function contributionStreak(contributionMonths: readonly YearMonth[], month: YearMonth): Streak {
  const months = new Set(contributionMonths);
  const includesMonth = months.has(month);
  let cursor = includesMonth ? month : addMonths(month, -1);
  let count = 0;
  while (months.has(cursor)) {
    count += 1;
    cursor = addMonths(cursor, -1);
  }
  return { months: count, includesMonth };
}

export interface CloseInput {
  month: YearMonth;
  lines: readonly CloseLine[];
  /** Meses (quaisquer) em que houve aporte feito. */
  contributionMonths: readonly YearMonth[];
  /** Transferências pendentes de meses anteriores. */
  overdueLines: ReadonlyArray<{ month: YearMonth; amount: Cents }>;
  spending?: readonly SpendingCheck[];
}

export function closeMonth(input: CloseInput): MonthClose {
  const byGroup = new Map<CloseGroup, CloseGroupSummary>();
  let planned = 0;
  let done = 0;
  let contributed = 0;
  let doneCount = 0;

  for (const line of input.lines) {
    const group = closeGroupOf(line.destination);
    const summary = byGroup.get(group) ?? { group, planned: 0, done: 0 };
    summary.planned += line.amount;
    planned += line.amount;
    if (line.status === 'done') {
      summary.done += line.amount;
      done += line.amount;
      doneCount += 1;
      if (isContribution(line.destination)) contributed += line.amount;
    }
    byGroup.set(group, summary);
  }

  const status: CloseStatus =
    input.lines.length === 0 ? 'no_income' : doneCount === input.lines.length ? 'done' : doneCount === 0 ? 'pending' : 'partial';

  const overdueByMonth = new Map<YearMonth, OverdueMonth>();
  for (const line of input.overdueLines) {
    if (line.month >= input.month) continue;
    const entry = overdueByMonth.get(line.month) ?? { month: line.month, count: 0, amount: 0 };
    entry.count += 1;
    entry.amount += line.amount;
    overdueByMonth.set(line.month, entry);
  }

  return {
    month: input.month,
    status,
    planned,
    done,
    doneShare: planned > 0 ? done / planned : 0,
    groups: CLOSE_GROUP_ORDER.flatMap((group) => {
      const summary = byGroup.get(group);
      return summary ? [summary] : [];
    }),
    contributed,
    streak: contributionStreak(input.contributionMonths, input.month),
    overdue: [...overdueByMonth.values()].sort((a, b) => (a.month < b.month ? -1 : 1)),
    spending: [...(input.spending ?? [])],
  };
}
