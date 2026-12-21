import { emptyMonthToDate } from './allocate';
import { monthlyRateFromAnnual } from './loan';
import type {
  AllocationRule,
  Cents,
  EnginePlan,
  EngineState,
  Goal,
  LoanState,
  PortfolioPosition,
} from './types';

/*
 * Plano de exemplo para os testes do motor: renda de R$ 5.000, dízimo de 10% (gasto em
 * porcentagem), dois gastos fixos, reserva, carteira e três metas (home studio, entrada e
 * quitação do carro). Só para testes: o app não tem plano padrão.
 */

/** Mês de referência usado pelos testes. */
export const TEST_MONTH = '2027-01';

export const RULE_IDS = {
  tithe: 'tithe',
  livingCosts: 'living-costs',
  leisure: 'leisure',
  emergency: 'emergency',
  portfolio: 'portfolio',
  goals: 'goals',
} as const;

export const GOAL_IDS = {
  studio: 'studio',
  carDownPayment: 'car-down-payment',
  carPayoff: 'car-payoff',
} as const;

export const EXAMPLE_LOAN = {
  principal: 3_600_000,
  monthlyRate: Number(monthlyRateFromAnnual(0.264).toFixed(6)),
  installment: 117_000,
  monthlyCosts: 120_000,
} as const;

interface PlanOverrides {
  /** Gastos fixos extras, cadastrados depois dos existentes. */
  extraExpenses?: Array<{ id: string; label: string; amount: Cents }>;
  /** Sem o dízimo (gasto em porcentagem). */
  withoutTithe?: boolean;
  targetAfterLoan?: Cents | null;
}

export function buildPlan(overrides: PlanOverrides = {}): EnginePlan {
  const expenses: AllocationRule[] = [
    ...(overrides.withoutTithe
      ? []
      : [{ id: RULE_IDS.tithe, kind: 'expense', label: 'Dízimo', mode: 'percent', percentBp: 1_000 } as const]),
    { id: RULE_IDS.livingCosts, kind: 'expense', label: 'Custos do dia a dia', mode: 'fixed', amount: 15_000 },
    { id: RULE_IDS.leisure, kind: 'expense', label: 'Lazer', mode: 'fixed', amount: 30_000 },
    ...(overrides.extraExpenses ?? []).map((expense) => ({ ...expense, kind: 'expense' as const, mode: 'fixed' as const })),
  ];

  const goals: Goal[] = [
    { id: GOAL_IDS.studio, name: 'Home studio', kind: 'savings', target: 750_000, productHint: 'CDB liquidez diária' },
    { id: GOAL_IDS.carDownPayment, name: 'Entrada do carro', kind: 'savings', target: 5_400_000, productHint: 'CDB' },
    {
      id: GOAL_IDS.carPayoff,
      name: 'Quitação do carro',
      kind: 'loan_payoff',
      target: EXAMPLE_LOAN.principal,
      productHint: 'CDB liquidez diária',
    },
  ];

  return {
    rules: [
      ...expenses,
      { id: RULE_IDS.emergency, kind: 'emergency_fund', label: 'Reserva de emergência', amount: 35_000 },
      { id: RULE_IDS.portfolio, kind: 'portfolio', label: 'Carteira de longo prazo', amount: 20_000 },
      { id: RULE_IDS.goals, kind: 'goals', label: 'Metas' },
    ],
    goals,
    emergencyFund: {
      target: 600_000,
      targetAfterLoan: overrides.targetAfterLoan === undefined ? 2_000_000 : overrides.targetAfterLoan,
    },
  };
}

export function buildState(overrides: Partial<EngineState> = {}): EngineState {
  return {
    monthToDate: emptyMonthToDate(TEST_MONTH),
    goalBalances: {},
    emergencyBalance: 0,
    loan: null,
    ...overrides,
  };
}

export function activeLoan(overrides: Partial<LoanState> = {}): LoanState {
  return {
    goalId: GOAL_IDS.carPayoff,
    status: 'active',
    balance: EXAMPLE_LOAN.principal,
    monthlyRate: EXAMPLE_LOAN.monthlyRate,
    installment: EXAMPLE_LOAN.installment,
    monthlyCosts: EXAMPLE_LOAN.monthlyCosts,
    ...overrides,
  };
}

const EXAMPLE_PORTFOLIO: ReadonlyArray<Omit<PortfolioPosition, 'quantity'>> = [
  { slot: 'cash', label: 'Caixa', ticker: 'Tesouro Selic', unitPrice: 1_900_000, minFraction: 0.01, targetBp: 2_500, unitLabel: 'título' },
  { slot: 'reits', label: 'FIIs', ticker: 'XFIX11', unitPrice: 1_100, minFraction: 1, targetBp: 2_500, unitLabel: 'cota' },
  { slot: 'equities', label: 'Ações', ticker: 'BOVA11', unitPrice: 15_000, minFraction: 1, targetBp: 2_500, unitLabel: 'cota' },
  { slot: 'international', label: 'Exterior', ticker: 'IVVB11', unitPrice: 42_000, minFraction: 1, targetBp: 2_500, unitLabel: 'cota' },
];

export function buildPositions(quantities: Partial<Record<PortfolioPosition['slot'], number>> = {}): PortfolioPosition[] {
  return EXAMPLE_PORTFOLIO.map((part) => ({ ...part, quantity: quantities[part.slot] ?? 0 }));
}

/** Soma das linhas por destino/rótulo, para asserts legíveis. */
export function amountsByLabel(lines: Array<{ label: string; amount: Cents }>): Record<string, Cents> {
  return lines.reduce<Record<string, Cents>>((acc, line) => {
    acc[line.label] = (acc[line.label] ?? 0) + line.amount;
    return acc;
  }, {});
}
