import type {
  AllocationRule,
  Cents,
  EnginePlan,
  EngineState,
  LoanState,
  MonthToDate,
  PortfolioContribution,
  PortfolioMode,
  PortfolioPosition,
  PortfolioSlot,
  YearMonth,
} from '../engine/types';
import { SLOT_ROTATION } from '../engine/portfolio';
import type { PlannedLoan } from '../engine/goals';
import type { ExpenseDraft, GoalDraft, PlanDraft } from '../plan/draft';
import type { Reconciliation } from './reconciliation';
import type {
  AllocationRuleRow,
  GoalRow,
  IncomeSourceRow,
  LoanRow,
  PlanRow,
  PortfolioPositionRow,
} from './schema';

/** Mapeamento puro entre linhas do banco, motor e rascunho do plano. Sem I/O. */

export interface PlanBundle {
  plan: PlanRow;
  /** Rendas ativas, em ordem. */
  incomeSources: IncomeSourceRow[];
  /** Regras ativas (sem as arquivadas), em ordem de prioridade. */
  rules: AllocationRuleRow[];
  /** Metas ativas, em ordem. */
  goals: GoalRow[];
  loan: LoanRow | null;
  positions: PortfolioPositionRow[];
}

/** Somas das transferências por destino. */
export interface Balances {
  goals: Record<string, Cents>;
  emergency: Cents;
  loanAmortized: Cents;
  portfolioQuantity: Partial<Record<PortfolioSlot, number>>;
}

/**
 * Saldos das transferências: "committed" conta pendentes + feitas; "done" só as feitas.
 * Os dois já trazem o offset dos saldos informados (saldo real), detalhado em `reconciliation`.
 */
export interface Ledger {
  committed: Balances;
  done: Balances;
  portfolioHistory: PortfolioContribution[];
  reconciliation: Reconciliation;
}

export function emptyBalances(): Balances {
  return { goals: {}, emergency: 0, loanAmortized: 0, portfolioQuantity: {} };
}

/** "2027-02-01" → "2027-02". */
export function dateToYearMonth(isoDate: string): YearMonth {
  return isoDate.slice(0, 7);
}

/** "2027-02" → "2027-02-01" (como o banco guarda o mês de referência). */
export function yearMonthToDate(ym: YearMonth): string {
  return `${ym}-01`;
}

/** Renda mensal do plano: soma das rendas cadastradas. */
export function monthlyIncome(bundle: Pick<PlanBundle, 'incomeSources'>): Cents {
  return bundle.incomeSources.reduce((sum, source) => sum + source.amount, 0);
}

export function toAllocationRule(row: AllocationRuleRow): AllocationRule {
  switch (row.kind) {
    case 'expense':
      if (row.percentBp !== null) {
        return { id: row.id, kind: 'expense', label: row.label, mode: 'percent', percentBp: row.percentBp };
      }
      if (row.dueMonth !== null) {
        return { id: row.id, kind: 'expense', label: row.label, mode: 'annual', annualAmount: row.amount ?? 0, dueMonth: row.dueMonth };
      }
      return { id: row.id, kind: 'expense', label: row.label, mode: 'fixed', amount: row.amount ?? 0 };
    case 'goals':
      return { id: row.id, kind: 'goals', label: row.label };
    case 'emergency_fund':
    case 'portfolio':
      return { id: row.id, kind: row.kind, label: row.label, amount: row.amount ?? 0 };
  }
}

export function toEnginePlan(bundle: PlanBundle): EnginePlan {
  return {
    rules: bundle.rules.map(toAllocationRule),
    goals: bundle.goals.map((goal) => ({
      id: goal.id,
      name: goal.name,
      kind: goal.kind,
      target: goal.target,
      productHint: goal.productHint,
    })),
    emergencyFund: {
      target: bundle.plan.emergencyTarget,
      targetAfterLoan: bundle.plan.emergencyTargetAfterLoan,
    },
  };
}

export function toLoanState(loan: LoanRow | null, balances: Balances): LoanState | null {
  if (!loan) return null;
  return {
    goalId: loan.goalId,
    status: loan.status,
    balance: Math.max(0, loan.balance - balances.loanAmortized),
    monthlyRate: loan.monthlyRate,
    installment: loan.installment,
    monthlyCosts: loan.monthlyCosts,
  };
}

export function toPlannedLoan(loan: LoanRow | null): PlannedLoan | null {
  if (!loan) return null;
  return {
    principal: loan.principal,
    monthlyRate: loan.monthlyRate,
    installment: loan.installment,
    monthlyCosts: loan.monthlyCosts,
  };
}

export function goalBalances(bundle: PlanBundle, balances: Balances): Record<string, Cents> {
  return Object.fromEntries(
    bundle.goals.map((goal) => [goal.id, goal.initialBalance + (balances.goals[goal.id] ?? 0)]),
  );
}

function sortedPositions(bundle: PlanBundle): PortfolioPositionRow[] {
  return [...bundle.positions].sort((a, b) => SLOT_ROTATION.indexOf(a.slot) - SLOT_ROTATION.indexOf(b.slot));
}

export function toPortfolioPositions(bundle: PlanBundle, balances: Balances): PortfolioPosition[] {
  return sortedPositions(bundle).map((row) => ({
    slot: row.slot,
    label: row.label,
    ticker: row.ticker,
    quantity: Number((row.initialQuantity + (balances.portfolioQuantity[row.slot] ?? 0)).toFixed(6)),
    unitPrice: row.unitPrice,
    minFraction: row.minFraction,
    targetBp: row.targetBp,
    unitLabel: row.unitLabel,
  }));
}

export interface EngineContext {
  plan: EnginePlan;
  state: EngineState;
  positions: PortfolioPosition[];
  history: PortfolioContribution[];
  portfolioMode: PortfolioMode;
}

/** Monta tudo que o motor precisa para dividir uma entrada, a partir do saldo comprometido. */
export function buildEngineContext(bundle: PlanBundle, ledger: Ledger, monthToDate: MonthToDate): EngineContext {
  return {
    plan: toEnginePlan(bundle),
    state: {
      monthToDate,
      goalBalances: goalBalances(bundle, ledger.committed),
      emergencyBalance: bundle.plan.emergencyInitialBalance + ledger.committed.emergency,
      loan: toLoanState(bundle.loan, ledger.committed),
    },
    positions: toPortfolioPositions(bundle, ledger.committed),
    history: ledger.portfolioHistory,
    portfolioMode: bundle.plan.portfolioMode,
  };
}

function toGoalDraft(goal: GoalRow, loan: LoanRow | null, ledger: Ledger): GoalDraft {
  const base = {
    id: goal.id,
    name: goal.name,
    saved: goal.initialBalance,
    plannedEnd: goal.plannedEnd ? dateToYearMonth(goal.plannedEnd) : null,
  };
  if (goal.kind === 'savings') return { ...base, kind: 'savings', target: goal.target };

  if (!loan || loan.goalId !== goal.id) throw new Error(`Financiamento da meta "${goal.name}" não encontrado`);
  const terms = {
    principal: loan.principal,
    monthlyRate: loan.monthlyRate,
    installments: loan.installments,
    installment: loan.installment,
    monthlyCosts: loan.monthlyCosts,
    startMonth: loan.startMonth ? dateToYearMonth(loan.startMonth) : null,
  };
  return {
    ...base,
    kind: 'loan_payoff',
    loan:
      loan.status === 'planned'
        ? { status: 'planned', ...terms }
        : // Saldo de hoje = base gravada − amortizações já feitas (ver savePlanDraft).
          { status: 'active', ...terms, balance: Math.max(0, loan.balance - ledger.done.loanAmortized) },
  };
}

/**
 * Plano gravado → rascunho, para as telas de edição (e, no futuro, para o assistente).
 * Valores "guardados" são os de antes do app; o que o app moveu fica no histórico.
 */
export function toPlanDraft(bundle: PlanBundle, ledger: Ledger): PlanDraft {
  const ruleAmount = (kind: 'emergency_fund' | 'portfolio') =>
    bundle.rules.find((rule) => rule.kind === kind)?.amount ?? 0;

  return {
    incomeSources: bundle.incomeSources.map((source) => ({ id: source.id, name: source.name, amount: source.amount })),
    expenses: bundle.rules
      .filter((rule) => rule.kind === 'expense')
      .map((rule): ExpenseDraft => {
        if (rule.percentBp !== null) {
          return { id: rule.id, name: rule.label, mode: 'percent', percentBp: rule.percentBp, tracked: rule.tracked };
        }
        if (rule.dueMonth !== null) {
          return { id: rule.id, name: rule.label, mode: 'annual', annualAmount: rule.amount ?? 0, dueMonth: rule.dueMonth };
        }
        return { id: rule.id, name: rule.label, mode: 'fixed', amount: rule.amount ?? 0, tracked: rule.tracked };
      }),
    emergencyFund: {
      saved: bundle.plan.emergencyInitialBalance,
      target: bundle.plan.emergencyTarget,
      targetAfterLoan: bundle.plan.emergencyTargetAfterLoan,
      monthly: ruleAmount('emergency_fund'),
    },
    portfolio: {
      monthly: ruleAmount('portfolio'),
      mode: bundle.plan.portfolioMode,
      parts: sortedPositions(bundle).map((row) => ({
        slot: row.slot,
        label: row.label,
        ticker: row.ticker,
        targetBp: row.targetBp,
        quantity: row.initialQuantity,
        unitPrice: row.unitPrice,
        minFraction: row.minFraction,
        unitLabel: row.unitLabel === 'título' ? 'título' : 'cota',
      })),
    },
    goals: bundle.goals.map((goal) => toGoalDraft(goal, bundle.loan, ledger)),
    settings: {
      monthTurnDay: bundle.plan.monthTurnDay,
      goalMonthlyYield: bundle.plan.goalMonthlyYield,
      payday: bundle.plan.payday,
    },
  };
}
