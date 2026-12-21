import { allocate } from '../engine/allocate';
import { monthsBetween } from '../engine/calendar';
import type { TimelineStatus } from '../engine/goals';
import type { Cents, Goal, YearMonth } from '../engine/types';
import type { GoalDraft, PlanDraft } from './draft';
import { draftToEngine, type PlanPreview, previewPlan } from './preview';

/*
 * Simulador "e se": compara o plano de hoje com uma versão hipotética (aumento por mês
 * e/ou uma renda extra agora). Puro e sem gravar nada: usa a mesma prévia da tela Plano.
 */

export interface WhatIf {
  /** Quanto a mais por mês (entra como uma renda a mais no plano). */
  monthlyRaise: Cents;
  /** Renda extra que entraria agora, uma vez só. */
  extraIncome: Cents;
}

export interface GoalWhatIf {
  goalId: string;
  name: string;
  kind: Goal['kind'];
  statusBefore: TimelineStatus;
  statusAfter: TimelineStatus;
  before: YearMonth | null;
  after: YearMonth | null;
  /** Meses a menos até concluir (null quando um dos lados não tem previsão). */
  monthsSooner: number | null;
}

export interface PlanSimulation {
  before: PlanPreview;
  after: PlanPreview;
  goals: GoalWhatIf[];
  /** Quanto a mais vai para as metas por mês com o aumento. */
  raiseToGoals: Cents;
  /** Quanto da renda extra vai para os gastos em % (o resto vai para as metas). */
  extraToExpenses: Cents;
  /** Quanto da renda extra sobra depois das metas (iria para a carteira). */
  extraToPortfolio: Cents;
}

export const NO_WHAT_IF: WhatIf = { monthlyRaise: 0, extraIncome: 0 };

/** Quanto ainda falta para a meta (financiamento ativo: o saldo devedor). */
function goalGap(goal: GoalDraft): Cents {
  if (goal.kind === 'savings') return Math.max(0, goal.target - goal.saved);
  if (goal.loan.status === 'active') return goal.loan.balance;
  return Math.max(0, goal.loan.principal - goal.saved);
}

/** Põe o valor numa meta: guarda (poupança ou financiamento a começar) ou amortiza (ativo). */
function addToGoal(goal: GoalDraft, amount: Cents): GoalDraft {
  if (goal.kind === 'loan_payoff' && goal.loan.status === 'active') {
    return { ...goal, loan: { ...goal.loan, balance: goal.loan.balance - amount } };
  }
  return { ...goal, saved: goal.saved + amount };
}

/**
 * Renda extra (regra 3): primeiro os gastos em %, e o resto vai para a meta da vez; a
 * sobra de uma meta concluída passa para a próxima (regra 4).
 */
function applyExtraIncome(draft: PlanDraft, extra: Cents, fromMonth: YearMonth) {
  if (extra <= 0) return { draft, toExpenses: 0, toPortfolio: 0 };
  const engine = draftToEngine(draft, fromMonth);
  const { lines } = allocate({ amount: extra, kind: 'extra' }, engine.plan, engine.state);
  const toExpenses = lines.filter((line) => line.destination === 'expense').reduce((sum, line) => sum + line.amount, 0);

  let remaining = extra - toExpenses;
  const goals = draft.goals.map((goal) => {
    const amount = Math.min(remaining, goalGap(goal));
    remaining -= amount;
    return amount > 0 ? addToGoal(goal, amount) : goal;
  });
  return { draft: { ...draft, goals }, toExpenses, toPortfolio: remaining };
}

export function simulatePlan(draft: PlanDraft, fromMonth: YearMonth, whatIf: WhatIf): PlanSimulation {
  const before = previewPlan(draft, fromMonth);

  const raised: PlanDraft =
    whatIf.monthlyRaise > 0
      ? { ...draft, incomeSources: [...draft.incomeSources, { name: 'Aumento (simulação)', amount: whatIf.monthlyRaise }] }
      : draft;
  const extra = applyExtraIncome(raised, whatIf.extraIncome, fromMonth);
  const after = previewPlan(extra.draft, fromMonth);

  const goals = before.timeline.map((entry): GoalWhatIf => {
    const next = after.timeline.find((candidate) => candidate.goalId === entry.goalId);
    const afterMonth = next?.projectedMonth ?? null;
    return {
      goalId: entry.goalId,
      name: entry.name,
      kind: entry.kind,
      statusBefore: entry.status,
      statusAfter: next?.status ?? entry.status,
      before: entry.projectedMonth,
      after: afterMonth,
      monthsSooner: entry.projectedMonth && afterMonth ? monthsBetween(afterMonth, entry.projectedMonth) : null,
    };
  });

  return {
    before,
    after,
    goals,
    raiseToGoals: after.budget.goals - before.budget.goals,
    extraToExpenses: extra.toExpenses,
    extraToPortfolio: extra.toPortfolio,
  };
}
