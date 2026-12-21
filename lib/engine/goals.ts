import { addMonths } from './calendar';
import { simulateLoan } from './loan';
import type { Cents, EnginePlan, EngineState, Goal, LoanState, YearMonth } from './types';

export function isGoalComplete(goal: Goal, balance: Cents, loan: LoanState | null): boolean {
  if (goal.kind === 'loan_payoff' && loan && loan.goalId === goal.id) {
    if (loan.status === 'paid') return true;
    if (loan.status === 'active') return loan.balance <= 0;
  }
  return balance >= goal.target;
}

/** A meta da vez: a primeira, em ordem, que ainda não foi concluída. */
export function currentGoal(plan: EnginePlan, state: Pick<EngineState, 'goalBalances' | 'loan'>): Goal | null {
  return (
    plan.goals.find((goal) => !isGoalComplete(goal, state.goalBalances[goal.id] ?? 0, state.loan)) ?? null
  );
}

export interface GoalProjection {
  /** Meses de aporte até bater a meta (0 = já batida). */
  months: number;
  /** Mês previsto para bater a meta. */
  month: YearMonth;
  /** Saldo no mês em que a meta é batida (inclui a sobra). */
  finalBalance: Cents;
}

/**
 * Projeta quando uma meta será batida com aportes mensais e rendimento composto.
 * O primeiro aporte acontece em `fromMonth`. Devolve null se a meta nunca for alcançada.
 */
export function projectGoal(
  goal: { target: Cents; saved: Cents },
  monthlyContribution: Cents,
  monthlyRate: number,
  fromMonth: YearMonth,
  maxMonths = 600,
): GoalProjection | null {
  if (goal.saved >= goal.target) {
    return { months: 0, month: addMonths(fromMonth, -1), finalBalance: goal.saved };
  }
  if (monthlyContribution <= 0 && (monthlyRate <= 0 || goal.saved <= 0)) return null;

  let balance = goal.saved;
  for (let month = 1; month <= maxMonths; month++) {
    balance = balance * (1 + monthlyRate) + monthlyContribution;
    if (balance >= goal.target) {
      return { months: month, month: addMonths(fromMonth, month - 1), finalBalance: Math.round(balance) };
    }
  }
  return null;
}

/** Dados do financiamento planejado, usados para projetar a quitação antes de ele existir. */
export interface PlannedLoan {
  principal: Cents;
  monthlyRate: number;
  installment: Cents;
  monthlyCosts: Cents;
}

export type TimelineStatus = 'done' | 'current' | 'upcoming';

export interface TimelineEntry {
  goalId: string;
  name: string;
  kind: Goal['kind'];
  status: TimelineStatus;
  /** Mês previsto de conclusão (null se já concluída ou impossível de prever). */
  projectedMonth: YearMonth | null;
}

export interface TimelineInput {
  plan: EnginePlan;
  state: Pick<EngineState, 'goalBalances' | 'loan'>;
  /** Quanto vai para as metas por mês (a parte "Metas" da divisão). */
  monthlyGoalContribution: Cents;
  monthlyRate: number;
  /** Mês do próximo aporte. */
  fromMonth: YearMonth;
  plannedLoan: PlannedLoan | null;
}

/**
 * Linha do tempo das metas: projeta cada uma em sequência, levando a sobra de uma
 * meta para a próxima. A quitação do financiamento é projetada com `simulateLoan`.
 */
export function projectTimeline(input: TimelineInput): TimelineEntry[] {
  const { plan, state, monthlyGoalContribution, monthlyRate, plannedLoan } = input;
  let month = input.fromMonth;
  let carry = 0;
  let foundCurrent = false;
  let unpredictable = false;

  return plan.goals.map((goal) => {
    const balance = state.goalBalances[goal.id] ?? 0;
    const base = { goalId: goal.id, name: goal.name, kind: goal.kind };

    if (isGoalComplete(goal, balance, state.loan)) {
      return { ...base, status: 'done', projectedMonth: null };
    }

    const status: TimelineStatus = foundCurrent ? 'upcoming' : 'current';
    foundCurrent = true;
    if (unpredictable) return { ...base, status, projectedMonth: null };

    if (goal.kind === 'savings') {
      const projection = projectGoal(
        { target: goal.target, saved: balance + carry },
        monthlyGoalContribution,
        monthlyRate,
        month,
      );
      if (!projection) {
        unpredictable = true;
        return { ...base, status, projectedMonth: null };
      }
      carry = Math.max(0, projection.finalBalance - goal.target);
      month = addMonths(projection.month, 1);
      return { ...base, status, projectedMonth: projection.month };
    }

    // Quitação do financiamento.
    const loan = state.loan && state.loan.goalId === goal.id ? state.loan : null;
    const terms =
      loan && loan.status === 'active'
        ? { balance: loan.balance, monthlyRate: loan.monthlyRate, installment: loan.installment, costs: loan.monthlyCosts }
        : plannedLoan
          ? {
              balance: Math.max(0, plannedLoan.principal - balance - carry),
              monthlyRate: plannedLoan.monthlyRate,
              installment: plannedLoan.installment,
              costs: plannedLoan.monthlyCosts,
            }
          : null;

    if (!terms) {
      unpredictable = true;
      return { ...base, status, projectedMonth: null };
    }
    if (terms.balance <= 0) return { ...base, status, projectedMonth: addMonths(month, -1) };

    try {
      const simulation = simulateLoan({
        balance: terms.balance,
        monthlyRate: terms.monthlyRate,
        installment: terms.installment,
        extraAmortization: Math.max(0, monthlyGoalContribution - terms.installment - terms.costs),
        startMonth: month,
      });
      month = addMonths(simulation.payoffMonth, 1);
      carry = 0;
      return { ...base, status, projectedMonth: simulation.payoffMonth };
    } catch {
      unpredictable = true;
      return { ...base, status, projectedMonth: null };
    }
  });
}
