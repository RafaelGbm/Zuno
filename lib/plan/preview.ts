import { allocate, emergencyTarget, emptyMonthToDate } from '../engine/allocate';
import { portfolioPartLabel } from '../engine/describe';
import { projectTimeline, type PlannedLoan, type TimelineEntry } from '../engine/goals';
import { splitByTarget } from '../engine/portfolio';
import type {
  AllocationLine,
  AllocationRule,
  Cents,
  EnginePlan,
  EngineState,
  Goal,
  LoanState,
  PortfolioPosition,
  YearMonth,
} from '../engine/types';
import { type DraftBudget, draftBudget, loanReferenceBalance, type PlanDraft } from './draft';
import { goalProductHint } from './suggestions';

/*
 * Do rascunho para o motor. Puro: serve para a prévia (perguntas iniciais, tela Plano e,
 * no futuro, a confirmação do assistente) sem tocar no banco.
 */

export interface DraftEngine {
  plan: EnginePlan;
  /** Estado com o que a pessoa já tinha guardado antes do app. */
  state: EngineState;
  positions: PortfolioPosition[];
  plannedLoan: PlannedLoan | null;
  monthlyIncome: Cents;
}

/** Ids provisórios para itens novos (sem id do banco). */
export const draftIds = {
  expense: (index: number, id: string | undefined) => id ?? `novo-gasto-${index}`,
  goal: (index: number, id: string | undefined) => id ?? `nova-meta-${index}`,
  emergencyFund: 'reserva',
  portfolio: 'carteira',
  goals: 'metas',
} as const;

export function draftToEngine(draft: PlanDraft, currentMonth: YearMonth): DraftEngine {
  const rules: AllocationRule[] = [
    ...draft.expenses.map((expense, index): AllocationRule => {
      const id = draftIds.expense(index, expense.id);
      switch (expense.mode) {
        case 'fixed':
          return { id, kind: 'expense', label: expense.name, mode: 'fixed', amount: expense.amount };
        case 'percent':
          return { id, kind: 'expense', label: expense.name, mode: 'percent', percentBp: expense.percentBp };
        case 'annual':
          return {
            id,
            kind: 'expense',
            label: expense.name,
            mode: 'annual',
            annualAmount: expense.annualAmount,
            dueMonth: expense.dueMonth,
          };
      }
    }),
    { id: draftIds.emergencyFund, kind: 'emergency_fund', label: 'Reserva de emergência', amount: draft.emergencyFund.monthly },
    { id: draftIds.portfolio, kind: 'portfolio', label: 'Carteira de longo prazo', amount: draft.portfolio.monthly },
    { id: draftIds.goals, kind: 'goals', label: 'Metas' },
  ];

  const goals: Goal[] = [];
  const goalBalances: Record<string, Cents> = {};
  let loan: LoanState | null = null;
  let plannedLoan: PlannedLoan | null = null;

  for (const [index, goal] of draft.goals.entries()) {
    const id = draftIds.goal(index, goal.id);
    goalBalances[id] = goal.saved;
    const productHint = goalProductHint(goal, currentMonth);
    if (goal.kind === 'savings') {
      goals.push({ id, name: goal.name, kind: 'savings', target: goal.target, productHint });
      continue;
    }
    // Antes de começar, a meta de quitação guarda o valor financiado para amortizar.
    goals.push({ id, name: goal.name, kind: 'loan_payoff', target: goal.loan.principal, productHint });
    loan = {
      goalId: id,
      status: goal.loan.status,
      balance: loanReferenceBalance(goal.loan),
      monthlyRate: goal.loan.monthlyRate,
      installment: goal.loan.installment,
      monthlyCosts: goal.loan.monthlyCosts,
    };
    plannedLoan = {
      principal: goal.loan.principal,
      monthlyRate: goal.loan.monthlyRate,
      installment: goal.loan.installment,
      monthlyCosts: goal.loan.monthlyCosts,
    };
  }

  const budget = draftBudget(draft);
  return {
    plan: {
      rules,
      goals,
      emergencyFund: { target: draft.emergencyFund.target, targetAfterLoan: draft.emergencyFund.targetAfterLoan },
    },
    state: {
      monthToDate: emptyMonthToDate(currentMonth),
      goalBalances,
      emergencyBalance: draft.emergencyFund.saved,
      loan,
    },
    positions: draft.portfolio.parts.map((part) => ({
      slot: part.slot,
      label: part.label,
      ticker: part.ticker,
      quantity: part.quantity,
      unitPrice: part.unitPrice,
      minFraction: part.minFraction,
      targetBp: part.targetBp,
      unitLabel: part.unitLabel,
    })),
    plannedLoan,
    monthlyIncome: budget.income,
  };
}

export interface PlanPreview {
  budget: DraftBudget;
  /** Como o próximo salário cheio seria dividido. */
  division: AllocationLine[];
  notes: string[];
  timeline: Array<TimelineEntry & { plannedEnd: YearMonth | null }>;
  emergency: {
    target: Cents;
    saved: Cents;
    /** Meses de aporte até completar a reserva (0 = completa; null = sem aporte). */
    monthsToFill: number | null;
  };
}

/** No modo dividir, a linha da carteira vira uma linha por parte (mesmos nomes do checklist). */
function expandPortfolio(lines: AllocationLine[], positions: PortfolioPosition[]): AllocationLine[] {
  return lines.flatMap((line) =>
    line.destination === 'portfolio'
      ? splitByTarget(line.amount, positions)
          .filter((share) => share.amount > 0)
          .map((share) => ({ ...line, amount: share.amount, label: portfolioPartLabel(share.part.label) }))
      : [line],
  );
}

/**
 * Prévia do plano a partir de `fromMonth` (o mês do próximo salário): divisão de um mês
 * cheio, previsão de cada meta e da reserva. Só funciona com rascunho já validado.
 */
export function previewPlan(draft: PlanDraft, fromMonth: YearMonth): PlanPreview {
  const engine = draftToEngine(draft, fromMonth);
  const budget = draftBudget(draft);
  const result =
    engine.monthlyIncome > 0
      ? allocate({ amount: engine.monthlyIncome, kind: 'salary' }, engine.plan, engine.state)
      : { lines: [], notes: [] };

  const timeline = projectTimeline({
    plan: engine.plan,
    state: engine.state,
    monthlyGoalContribution: Math.max(0, budget.goals),
    monthlyRate: draft.settings.goalMonthlyYield,
    fromMonth,
    plannedLoan: engine.plannedLoan,
  }).map((entry, index) => ({ ...entry, plannedEnd: draft.goals[index]?.plannedEnd ?? null }));

  const target = emergencyTarget(engine.plan, null);
  const gap = Math.max(0, target - draft.emergencyFund.saved);
  const monthsToFill = gap === 0 ? 0 : draft.emergencyFund.monthly > 0 ? Math.ceil(gap / draft.emergencyFund.monthly) : null;

  return {
    budget,
    division: draft.portfolio.mode === 'split' ? expandPortfolio(result.lines, engine.positions) : result.lines,
    notes: result.notes,
    timeline,
    emergency: { target, saved: draft.emergencyFund.saved, monthsToFill },
  };
}
