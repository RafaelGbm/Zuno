/** Valor monetário em centavos inteiros. Nunca use float para dinheiro. */
export type Cents = number;

/** Mês de referência no formato `YYYY-MM`. */
export type YearMonth = string;

/**
 * Tipo de entrada de dinheiro.
 * - `salary`: renda recorrente (salário, estágio, pró-labore...). Passa pela cascata com cotas mensais.
 * - `extra`: renda extra. Só os gastos em porcentagem e depois a meta da vez.
 */
export type IncomeKind = 'salary' | 'extra';

export interface Income {
  amount: Cents;
  kind: IncomeKind;
}

/**
 * Regras de divisão, sempre em ordem de prioridade.
 * Gasto pode ser:
 * - valor fixo por mês (cota mensal, só salário);
 * - porcentagem de toda entrada, inclusive renda extra (ex.: dízimo de 10%);
 * - conta anual (IPVA, seguro): junta um pouco por mês, só no salário, para ter o valor
 *   inteiro no mês do vencimento (`dueMonth`, de 1 a 12).
 */
export type AllocationRule =
  | { id: string; kind: 'expense'; label: string; mode: 'fixed'; amount: Cents }
  | { id: string; kind: 'expense'; label: string; mode: 'percent'; percentBp: number }
  | { id: string; kind: 'expense'; label: string; mode: 'annual'; annualAmount: Cents; dueMonth: number }
  | { id: string; kind: 'emergency_fund'; label: string; amount: Cents }
  | { id: string; kind: 'portfolio'; label: string; amount: Cents }
  | { id: string; kind: 'goals'; label: string };

export type GoalKind = 'savings' | 'loan_payoff';

export interface Goal {
  id: string;
  name: string;
  kind: GoalKind;
  /** Valor-alvo. Para `loan_payoff`, é o valor a guardar enquanto o financiamento não começa. */
  target: Cents;
  /** Onde o dinheiro da meta fica guardado, ex.: "CDB liquidez diária". */
  productHint: string;
}

export interface EmergencyFundPlan {
  target: Cents;
  /** Meta da reserva depois que o financiamento começar (null = a mesma de sempre). */
  targetAfterLoan: Cents | null;
}

export interface EnginePlan {
  rules: AllocationRule[];
  /** Metas em ordem: uma de cada vez. */
  goals: Goal[];
  emergencyFund: EmergencyFundPlan;
}

export type LoanStatus = 'planned' | 'active' | 'paid';

export interface LoanState {
  goalId: string;
  status: LoanStatus;
  /** Saldo devedor atual. */
  balance: Cents;
  /** Taxa mensal como fração (0.0197 = 1,97% a.m.). */
  monthlyRate: number;
  installment: Cents;
  /** Custos mensais do bem financiado (seguro, impostos, manutenção). */
  monthlyCosts: Cents;
}

/** Quanto das cotas mensais já foi preenchido por salários do mesmo mês. */
export interface MonthToDate {
  /** Mês de referência da entrada. */
  month: YearMonth;
  byRule: Record<string, Cents>;
  /**
   * Gastos anuais: quanto já foi juntado no ciclo atual ANTES deste mês (o deste mês
   * está em `byRule`). O ciclo são os 12 meses que terminam no mês do vencimento.
   */
  annualSaved: Record<string, Cents>;
  loanInstallment: Cents;
  loanCosts: Cents;
}

export interface EngineState {
  monthToDate: MonthToDate;
  /** Saldo comprometido de cada meta (transferências feitas + pendentes). */
  goalBalances: Record<string, Cents>;
  /** Saldo comprometido da reserva (transferências feitas + pendentes). */
  emergencyBalance: Cents;
  loan: LoanState | null;
}

export type Destination =
  | 'expense'
  | 'emergency_fund'
  | 'portfolio'
  | 'goal'
  | 'loan_installment'
  | 'loan_costs'
  | 'loan_amortization';

export interface AllocationLine {
  destination: Destination;
  amount: Cents;
  /** Nome do destino, ex.: "Dízimo", "Lazer", "Home studio". */
  label: string;
  /** Motivo em uma frase. */
  reason: string;
  ruleId: string | null;
  goalId: string | null;
}

export interface AllocationResult {
  lines: AllocationLine[];
  /** Meta da vez depois desta entrada (null quando todas estão concluídas). */
  currentGoalId: string | null;
  /** Metas concluídas por esta entrada. */
  completedGoalIds: string[];
  /** Avisos e informações para mostrar junto da divisão. */
  notes: string[];
}

export type PortfolioSlot = 'cash' | 'reits' | 'equities' | 'international';

/**
 * Como o aporte mensal da carteira é investido.
 * - `rebalance`: tudo na parte mais abaixo do alvo (método; uma compra por mês).
 * - `split`: cada parte recebe a sua porcentagem do aporte, todo mês.
 */
export type PortfolioMode = 'rebalance' | 'split';

export interface PortfolioPosition {
  slot: PortfolioSlot;
  /** Nome da parte: Caixa, FIIs, Ações, Exterior. */
  label: string;
  /** Ativo da parte: "Tesouro Selic", "XFIX11"... */
  ticker: string;
  /** Quantidade atual (pode ser fracionária, ex.: 0,03 título). */
  quantity: number;
  /** Preço de uma unidade inteira, em centavos. */
  unitPrice: Cents;
  /** Menor fração comprável: 1 para cotas, 0.01 para Tesouro Direto. */
  minFraction: number;
  /** Peso alvo em basis points (2500 = 25%). */
  targetBp: number;
  /** "cota" ou "título". */
  unitLabel: string;
}

export interface PortfolioContribution {
  month: YearMonth;
  slot: PortfolioSlot;
  /** Valor destinado à carteira naquele mês. */
  amount: Cents;
  /** Quanto foi de fato usado na compra (o resto fica acumulado). */
  spent: Cents;
}

/**
 * Por que a carteira escolheu esta parte:
 * - `accumulating`: continua juntando para a cota da mesma parte;
 * - `rebalance`: é a parte mais abaixo do alvo;
 * - `rotation`: empate, vale o rodízio;
 * - `opportunity`: caiu mais de 10% em 30 dias e a reserva está completa;
 * - `split`: modo dividir (cada parte recebe a sua %).
 */
export type PortfolioPick = 'accumulating' | 'rebalance' | 'rotation' | 'opportunity' | 'split';

/** Variação de uma parte da carteira em 30 dias (-0,12 = queda de 12%). */
export interface PortfolioChange {
  slot: PortfolioSlot;
  change30d: number;
}

export interface PortfolioSuggestion {
  slot: PortfolioSlot;
  pick: PortfolioPick;
  label: string;
  ticker: string;
  unitLabel: string;
  mode: 'buy' | 'accumulate';
  /** Parte do aporte deste mês que vai para esta parte da carteira. */
  contribution: Cents;
  /** Aporte do mês + saldo acumulado de meses anteriores. */
  available: Cents;
  quantity: number;
  spend: Cents;
  /** O que fica na corretora para o mês seguinte. */
  carryOver: Cents;
  reason: string;
}
