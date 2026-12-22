import { emergencyTarget, monthlyBudget } from '../engine/allocate';
import { addMonths } from '../engine/calendar';
import { currentGoal, projectTimeline, type TimelineEntry } from '../engine/goals';
import type { MarketRates } from '../engine/fixed-income';
import { simulateLoan } from '../engine/loan';
import { emergencyPace, type EmergencyPace, goalPace, type GoalPace } from '../engine/pace';
import {
  accumulatedCash,
  nextPortfolioSlot,
  pickOpportunity,
  portfolioGaps,
  splitPortfolioContribution,
} from '../engine/portfolio';
import type { MonthSpending } from '../engine/spending';
import { buildMonthlyTips, type MonthlyTips, type TipLine } from '../engine/tips';
import type {
  Cents,
  Destination,
  IncomeKind,
  PortfolioPick,
  PortfolioPosition,
  PortfolioSlot,
  PortfolioSuggestion,
  YearMonth,
} from '../engine/types';
import {
  dateToYearMonth,
  goalBalances,
  type Ledger,
  monthlyIncome,
  type PlanBundle,
  toEnginePlan,
  toLoanState,
  toPlannedLoan,
  toPortfolioPositions,
} from '../db/mappers';
import { portfolioChanges, withMarketPrices } from '../market/apply';
import type { Freshness, MarketData } from '../market/types';

/** Linha de transferência como o dashboard precisa (serializável para o cliente). */
export interface ChecklistRow {
  id: string;
  incomeId: string;
  month: YearMonth;
  destination: Destination;
  label: string;
  amount: Cents;
  instruction: string;
  reason: string;
  status: 'pending' | 'done';
  goalId: string | null;
  portfolioSlot: PortfolioSlot | null;
  portfolioQuantity: number | null;
  portfolioSpend: Cents | null;
  portfolioPick: PortfolioPick | null;
}

export interface IncomeSummary {
  id: string;
  amount: Cents;
  kind: IncomeKind;
  /** Nome da origem na época, ex.: "Salário completo". */
  label: string;
  receivedOn: string;
}

export interface DashboardInput {
  bundle: PlanBundle;
  ledger: Ledger;
  month: YearMonth;
  monthIncomes: IncomeSummary[];
  monthAllocations: ChecklistRow[];
  pending: ChecklistRow[];
  /** null = sem dados de mercado (preços do plano e dicas sem números). */
  market: MarketData | null;
  /** Gasto real do mês anterior (regra 7, gastar bem). */
  previousSpending?: MonthSpending | null;
}

export interface CurrentGoalView {
  id: string;
  name: string;
  kind: 'savings' | 'loan_payoff';
  target: Cents;
  /** Já transferido (marcado como feito). */
  saved: Cents;
  /** Dividido mas ainda não transferido. */
  pending: Cents;
  productHint: string;
  projectedMonth: YearMonth | null;
  plannedEnd: YearMonth | null;
  monthlyContribution: Cents;
  pace: GoalPace;
}

export interface DivisionGroup {
  key: string;
  destination: Destination;
  label: string;
  amount: Cents;
  doneAmount: Cents;
}

export interface PortfolioPartView {
  slot: PortfolioSlot;
  label: string;
  ticker: string;
  value: Cents;
  share: number;
  /** Peso alvo (0 a 1). */
  targetShare: number;
  /** Quanto falta para a parte chegar ao alvo. */
  missing: Cents;
  /** Variação em 30 dias (null sem cotação). */
  change30d: number | null;
}

export interface LoanView {
  status: 'planned' | 'active' | 'paid';
  principal: Cents;
  balance: Cents;
  monthlyRate: number;
  installment: Cents;
  extraAmortization: Cents;
  /** Quitação com a amortização extra. */
  payoffMonths: number | null;
  payoffMonth: YearMonth | null;
  /** Quitação só com as parcelas normais. */
  baselineMonths: number | null;
  interestSaved: Cents | null;
}

/** Próximo aporte da carteira: uma parte (método) ou dividido entre as partes. */
export type PortfolioNext =
  | { mode: 'rebalance'; suggestion: PortfolioSuggestion }
  | { mode: 'split'; parts: PortfolioSuggestion[] };

/** De onde vieram os números de mercado, para a tela avisar quando estão velhos ou faltando. */
export interface MarketStatus {
  rates: { values: MarketRates; date: string; freshness: Freshness } | null;
  brapi: MarketData['brapi'];
  /** Tickers da carteira sem cotação. */
  missingQuotes: string[];
  /** Data da cotação mais antiga que não é de hoje (null = todas de hoje ou nenhuma). */
  staleQuotesDate: string | null;
}

export interface DashboardView {
  month: YearMonth;
  /** Rendas do plano, para as opções do "Recebi". */
  incomeSources: Array<{ id: string; name: string; amount: Cents }>;
  hasSalaryThisMonth: boolean;
  monthIncomes: IncomeSummary[];
  currentGoal: CurrentGoalView | null;
  division: { groups: DivisionGroup[]; total: Cents };
  pending: ChecklistRow[];
  emergency: { saved: Cents; committed: Cents; target: Cents; monthly: Cents; pace: EmergencyPace };
  portfolio: {
    parts: PortfolioPartView[];
    total: Cents;
    accumulated: Cents;
    monthly: Cents;
    next: PortfolioNext | null;
  };
  loan: LoanView | null;
  timeline: Array<TimelineEntry & { plannedEnd: YearMonth | null; pace: GoalPace }>;
  tips: MonthlyTips;
  market: MarketStatus | null;
}

function simulateSafely(input: Parameters<typeof simulateLoan>[0]) {
  try {
    return simulateLoan(input);
  } catch {
    return null;
  }
}

/** Linha gravada → linha das dicas (a sugestão da carteira é refeita com o que o banco guarda). */
export function toTipLine(row: ChecklistRow, positions: readonly PortfolioPosition[], mode: 'rebalance' | 'split'): TipLine {
  const position = row.portfolioSlot ? positions.find((item) => item.slot === row.portfolioSlot) : undefined;
  return {
    destination: row.destination,
    amount: row.amount,
    label: row.label,
    goalId: row.goalId,
    portfolio:
      row.portfolioSlot && position
        ? {
            slot: row.portfolioSlot,
            pick: row.portfolioPick ?? (mode === 'split' ? 'split' : 'rebalance'),
            label: position.label,
            ticker: position.ticker,
            unitLabel: position.unitLabel,
            mode: (row.portfolioQuantity ?? 0) > 0 ? 'buy' : 'accumulate',
            quantity: row.portfolioQuantity ?? 0,
            spend: row.portfolioSpend ?? 0,
            reason: row.reason,
          }
        : null,
  };
}

function marketStatus(market: MarketData | null): MarketStatus | null {
  if (!market) return null;
  const staleDates = Object.values(market.quotes)
    .filter((quote) => quote.freshness === 'stale')
    .map((quote) => quote.date)
    .sort();
  return {
    rates: market.rates,
    brapi: market.brapi,
    missingQuotes: market.missingQuotes,
    staleQuotesDate: staleDates[0] ?? null,
  };
}

/** Monta a visão do dashboard a partir dos dados do banco. Pura: sem I/O. */
export function buildDashboard(input: DashboardInput): DashboardView {
  const { bundle, ledger, month, market } = input;
  const plan = toEnginePlan(bundle);
  const committedGoals = goalBalances(bundle, ledger.committed);
  const doneGoals = goalBalances(bundle, ledger.done);
  const loanCommitted = toLoanState(bundle.loan, ledger.committed);
  const budget = monthlyBudget(plan, monthlyIncome(bundle));
  const hasSalaryThisMonth = input.monthIncomes.some((income) => income.kind === 'salary');
  const goalRowsById = new Map(bundle.goals.map((goal) => [goal.id, goal]));
  const fromMonth = hasSalaryThisMonth ? addMonths(month, 1) : month;
  const goalYield = bundle.plan.goalMonthlyYield;

  const timeline = projectTimeline({
    plan,
    state: { goalBalances: committedGoals, loan: loanCommitted },
    monthlyGoalContribution: budget.goals,
    monthlyRate: goalYield,
    fromMonth,
    plannedLoan: toPlannedLoan(bundle.loan),
  }).map((entry) => {
    const plannedEndDate = goalRowsById.get(entry.goalId)?.plannedEnd;
    const plannedEnd = plannedEndDate ? dateToYearMonth(plannedEndDate) : null;
    const goal = plan.goals.find((item) => item.id === entry.goalId);
    const done = entry.status === 'done';
    const pace = goalPace({
      target: goal?.target ?? 0,
      saved: done ? (goal?.target ?? 0) : (committedGoals[entry.goalId] ?? 0),
      plannedEnd,
      projectedMonth: entry.projectedMonth,
      fromMonth,
      monthlyRate: goalYield,
    });
    // Quitação: o aporte para chegar a tempo não é uma conta de poupança.
    return { ...entry, plannedEnd, pace: entry.kind === 'loan_payoff' ? { ...pace, requiredMonthly: null } : pace };
  });

  const goal = currentGoal(plan, { goalBalances: committedGoals, loan: loanCommitted });
  let currentGoalView: CurrentGoalView | null = null;
  if (goal) {
    const entry = timeline.find((item) => item.goalId === goal.id);
    const loanActive = goal.kind === 'loan_payoff' && bundle.loan?.status === 'active' && bundle.loan.goalId === goal.id;
    const doneLoan = toLoanState(bundle.loan, ledger.done);
    currentGoalView = {
      id: goal.id,
      name: goal.name,
      kind: goal.kind,
      target: loanActive && bundle.loan ? bundle.loan.principal : goal.target,
      saved: loanActive && bundle.loan && doneLoan ? bundle.loan.principal - doneLoan.balance : (doneGoals[goal.id] ?? 0),
      pending:
        loanActive && doneLoan && loanCommitted
          ? doneLoan.balance - loanCommitted.balance
          : (committedGoals[goal.id] ?? 0) - (doneGoals[goal.id] ?? 0),
      productHint: goal.productHint,
      projectedMonth: entry?.projectedMonth ?? null,
      plannedEnd: entry?.plannedEnd ?? null,
      monthlyContribution: budget.goals,
      pace: entry?.pace ?? { status: 'stalled', monthsLate: null, requiredMonthly: null },
    };
  }

  // Divisão do mês agrupada por destino (soma as entradas do mês).
  const groups = new Map<string, DivisionGroup>();
  for (const row of input.monthAllocations) {
    const key = `${row.destination}:${row.label}`;
    const group = groups.get(key) ?? { key, destination: row.destination, label: row.label, amount: 0, doneAmount: 0 };
    group.amount += row.amount;
    if (row.status === 'done') group.doneAmount += row.amount;
    groups.set(key, group);
  }
  const divisionGroups = [...groups.values()];

  const emergencyGoal = emergencyTarget(plan, loanCommitted);
  const emergencyRule = plan.rules.find((rule) => rule.kind === 'emergency_fund');
  const portfolioRule = plan.rules.find((rule) => rule.kind === 'portfolio');
  const emergencyMonthly = emergencyRule && 'amount' in emergencyRule ? emergencyRule.amount : 0;
  const emergencySaved = bundle.plan.emergencyInitialBalance + ledger.done.emergency;
  const emergencyCommitted = bundle.plan.emergencyInitialBalance + ledger.committed.emergency;

  // Carteira com os preços do dia (o que não tem cotação fica com o preço do plano).
  const donePositions = withMarketPrices(toPortfolioPositions(bundle, ledger.done), market);
  const committedPositions = withMarketPrices(toPortfolioPositions(bundle, ledger.committed), market);
  const gaps = portfolioGaps(donePositions);
  const portfolioTotal = gaps.reduce((sum, gap) => sum + gap.value, 0);
  const monthlyPortfolio = portfolioRule && 'amount' in portfolioRule ? portfolioRule.amount : 0;
  const changes = portfolioChanges(donePositions, market);
  const portfolioMode = bundle.plan.portfolioMode;

  let next: PortfolioNext | null = null;
  if (monthlyPortfolio > 0 && committedPositions.length > 0) {
    if (portfolioMode === 'split') {
      next = {
        mode: 'split',
        parts: splitPortfolioContribution(ledger.portfolioHistory, committedPositions, monthlyPortfolio).filter(
          (part) => part.contribution > 0,
        ),
      };
    } else {
      const opportunity = pickOpportunity(changes, committedPositions, emergencyCommitted >= emergencyGoal);
      next = {
        mode: 'rebalance',
        suggestion: nextPortfolioSlot(ledger.portfolioHistory, committedPositions, monthlyPortfolio, { opportunity }),
      };
    }
  }

  let loanView: LoanView | null = null;
  if (bundle.loan && loanCommitted) {
    const loan = bundle.loan;
    const startMonth = loan.startMonth ? dateToYearMonth(loan.startMonth) : addMonths(month, 1);
    const balance = loan.status === 'planned' ? loan.principal : loanCommitted.balance;
    // Com o financiamento rodando, a parte das metas paga parcela + custos e amortiza o resto.
    const extra = Math.max(0, budget.goals - loan.installment - loan.monthlyCosts);
    const withExtra = simulateSafely({ balance, monthlyRate: loan.monthlyRate, installment: loan.installment, extraAmortization: extra, startMonth });
    const baseline = simulateSafely({ balance, monthlyRate: loan.monthlyRate, installment: loan.installment, extraAmortization: 0, startMonth });
    loanView = {
      status: loan.status,
      principal: loan.principal,
      balance,
      monthlyRate: loan.monthlyRate,
      installment: loan.installment,
      extraAmortization: extra,
      payoffMonths: withExtra?.months ?? null,
      payoffMonth: loan.status === 'active' ? (withExtra?.payoffMonth ?? null) : null,
      baselineMonths: baseline?.months ?? null,
      interestSaved: withExtra && baseline ? baseline.totalInterest - withExtra.totalInterest : null,
    };
  }

  const tips = buildMonthlyTips({
    month,
    lines: input.monthAllocations.map((row) => toTipLine(row, donePositions, portfolioMode)),
    goals: timeline.map((entry) => {
      const item = plan.goals.find((candidate) => candidate.id === entry.goalId);
      return {
        id: entry.goalId,
        name: entry.name,
        kind: entry.kind,
        target: item?.target ?? 0,
        saved: committedGoals[entry.goalId] ?? 0,
        plannedEnd: entry.plannedEnd,
        projectedMonth: entry.projectedMonth,
      };
    }),
    emergency: { balance: emergencyCommitted, target: emergencyGoal },
    loan: loanCommitted,
    monthlyGoalContribution: budget.goals,
    rates: market?.rates?.values ?? null,
    portfolioMode,
    portfolioChanges: changes,
    extraIncome: input.monthIncomes.filter((income) => income.kind === 'extra').reduce((sum, income) => sum + income.amount, 0),
    previousSpending: input.previousSpending ?? null,
  });

  return {
    month,
    incomeSources: bundle.incomeSources.map((source) => ({ id: source.id, name: source.name, amount: source.amount })),
    hasSalaryThisMonth,
    monthIncomes: input.monthIncomes,
    currentGoal: currentGoalView,
    division: { groups: divisionGroups, total: divisionGroups.reduce((sum, group) => sum + group.amount, 0) },
    pending: input.pending,
    emergency: {
      saved: emergencySaved,
      committed: emergencyCommitted,
      target: emergencyGoal,
      monthly: emergencyMonthly,
      pace: emergencyPace({
        balance: emergencyCommitted,
        target: emergencyGoal,
        monthly: emergencyMonthly,
        monthlyExpenses: budget.expenses,
        fromMonth,
      }),
    },
    portfolio: {
      parts: donePositions.map((position, index) => {
        const gap = gaps[index];
        return {
          slot: position.slot,
          label: position.label,
          ticker: position.ticker,
          value: gap?.value ?? 0,
          share: gap?.share ?? 0,
          targetShare: position.targetBp / 10_000,
          missing: gap?.missing ?? 0,
          change30d: changes.find((change) => change.slot === position.slot)?.change30d ?? null,
        };
      }),
      total: portfolioTotal,
      accumulated: accumulatedCash(ledger.portfolioHistory),
      monthly: monthlyPortfolio,
      next,
    },
    loan: loanView,
    timeline,
    tips,
    market: marketStatus(market),
  };
}
