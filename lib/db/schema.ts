import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { authUsers } from 'drizzle-orm/supabase';

/*
 * Convenções:
 * - dinheiro em centavos (bigint, lido como number);
 * - taxas e quantidades em numeric;
 * - meses de referência guardados como date no dia 1 (2027-02-01);
 * - RLS ligada em todas as tabelas e sem policies: só o servidor (Drizzle, conexão
 *   direta) acessa. A API pública do Supabase (PostgREST) não enxerga nada.
 */

const money = () => bigint({ mode: 'number' });
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const incomeKind = pgEnum('income_kind', ['salary', 'extra']);
export const ruleKind = pgEnum('rule_kind', ['expense', 'emergency_fund', 'portfolio', 'goals']);
export const goalKind = pgEnum('goal_kind', ['savings', 'loan_payoff']);
export const allocationDestination = pgEnum('allocation_destination', [
  'expense',
  'emergency_fund',
  'portfolio',
  'goal',
  'loan_installment',
  'loan_costs',
  'loan_amortization',
]);
export const allocationStatus = pgEnum('allocation_status', ['pending', 'done']);
export const portfolioSlot = pgEnum('portfolio_slot', ['cash', 'reits', 'equities', 'international']);
/** Como o aporte da carteira é investido: tudo na parte mais atrasada (método) ou dividido pelas %. */
export const portfolioMode = pgEnum('portfolio_mode', ['rebalance', 'split']);
/** Por que a carteira escolheu a parte (ver `PortfolioPick` no motor). */
export const portfolioPick = pgEnum('portfolio_pick', ['accumulating', 'rebalance', 'rotation', 'opportunity', 'split']);
export const loanStatus = pgEnum('loan_status', ['planned', 'active', 'paid']);
export const marketSnapshotKind = pgEnum('market_snapshot_kind', ['rate', 'quote', 'fixed_income']);

export const plans = pgTable(
  'plans',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    name: text().notNull().default('Meu plano'),
    monthTurnDay: smallint().notNull().default(25),
    goalMonthlyYield: numeric({ precision: 8, scale: 6, mode: 'number' }).notNull(),
    emergencyTarget: money().notNull().default(0),
    /** Alvo maior da reserva depois que o financiamento começar (null = não muda). */
    emergencyTargetAfterLoan: money(),
    emergencyInitialBalance: money().notNull().default(0),
    portfolioMode: portfolioMode().notNull().default('rebalance'),
    /** Quando a pessoa terminou as perguntas iniciais. Null = ainda não configurou o plano. */
    onboardedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('plans_user_id_key').on(t.userId),
    check('plans_month_turn_day_range', sql`${t.monthTurnDay} between 1 and 31`),
  ],
).enableRLS();

/** Rendas recorrentes (salário, estágio...). Valor esperado por mês. */
export const incomeSources = pgTable(
  'income_sources',
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    amount: money().notNull(),
    position: integer().notNull(),
    /** Renda removida: some do Recebi, mas as entradas antigas continuam com o nome da época. */
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('income_sources_plan_position_idx').on(t.planId, t.position),
    check('income_sources_amount_positive', sql`${t.amount} > 0`),
  ],
).enableRLS();

export const allocationRules = pgTable(
  'allocation_rules',
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    kind: ruleKind().notNull(),
    label: text().notNull(),
    /** Ordem na cascata (menor = antes). */
    priority: integer().notNull(),
    /** Cota mensal (gastos fixos, reserva e carteira) ou, na conta anual, o valor do ano. */
    amount: money(),
    /** Gasto em porcentagem de toda entrada, em basis points (1000 = 10%). */
    percentBp: integer(),
    /** Conta anual (IPVA, seguro): mês do vencimento (1 a 12). Com ele, `amount` é o valor do ano. */
    dueMonth: smallint(),
    /** Gasto removido: some das próximas divisões, mas o histórico continua apontando para ele. */
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('allocation_rules_plan_priority_idx').on(t.planId, t.priority),
    check('allocation_rules_amount_non_negative', sql`${t.amount} is null or ${t.amount} >= 0`),
    // Gasto é valor fixo OU porcentagem, nunca os dois.
    check(
      'allocation_rules_expense_value',
      sql`${t.kind} <> 'expense' or ((${t.amount} is null) <> (${t.percentBp} is null))`,
    ),
    check('allocation_rules_percent_range', sql`${t.percentBp} is null or ${t.percentBp} between 1 and 10000`),
    // Conta anual: só em gasto com valor, e o mês vai de 1 a 12.
    check(
      'allocation_rules_due_month',
      sql`${t.dueMonth} is null or (${t.kind} = 'expense' and ${t.amount} is not null and ${t.dueMonth} between 1 and 12)`,
    ),
  ],
).enableRLS();

export const goals = pgTable(
  'goals',
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    kind: goalKind().notNull(),
    name: text().notNull(),
    target: money().notNull(),
    initialBalance: money().notNull().default(0),
    plannedEnd: date({ mode: 'string' }),
    productHint: text().notNull(),
    /** Meta removida: some da fila, mas o histórico continua apontando para ela. */
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('goals_plan_position_idx').on(t.planId, t.position)],
).enableRLS();

export const incomes = pgTable(
  'incomes',
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    amount: money().notNull(),
    kind: incomeKind().notNull(),
    /** Renda cadastrada (null = salário completo, somando todas, ou renda extra). */
    sourceId: uuid().references(() => incomeSources.id, { onDelete: 'set null' }),
    /** Nome da origem no momento da entrada, ex.: "Salário completo", "Estágio", "Renda extra". */
    label: text().notNull(),
    /** De onde veio o registro: hoje só "manual" (botão Recebi). */
    channel: text().notNull().default('manual'),
    receivedOn: date({ mode: 'string' }).notNull(),
    referenceMonth: date({ mode: 'string' }).notNull(),
    note: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index('incomes_plan_month_idx').on(t.planId, t.referenceMonth),
    check('incomes_amount_positive', sql`${t.amount} > 0`),
  ],
).enableRLS();

export const allocations = pgTable(
  'allocations',
  {
    id: uuid().primaryKey().defaultRandom(),
    incomeId: uuid()
      .notNull()
      .references(() => incomes.id, { onDelete: 'cascade' }),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    destination: allocationDestination().notNull(),
    /** Nome do destino no momento da divisão (não muda se o gasto for renomeado). */
    label: text().notNull(),
    amount: money().notNull(),
    reason: text().notNull(),
    instruction: text().notNull(),
    ruleId: uuid().references(() => allocationRules.id, { onDelete: 'set null' }),
    goalId: uuid().references(() => goals.id, { onDelete: 'set null' }),
    portfolioSlot: portfolioSlot(),
    portfolioQuantity: numeric({ precision: 18, scale: 6, mode: 'number' }),
    portfolioSpend: money(),
    /** Motivo da escolha da parte (null nas linhas antigas e fora da carteira). */
    portfolioPick: portfolioPick(),
    status: allocationStatus().notNull().default('pending'),
    doneAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('allocations_plan_status_idx').on(t.planId, t.status),
    index('allocations_income_idx').on(t.incomeId),
    check('allocations_amount_non_negative', sql`${t.amount} >= 0`),
  ],
).enableRLS();

export const portfolioPositions = pgTable(
  'portfolio_positions',
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    slot: portfolioSlot().notNull(),
    label: text().notNull(),
    ticker: text().notNull(),
    targetBp: integer().notNull().default(2_500),
    /** Quantidade que já existia antes do app. As compras do app somam por cima. */
    initialQuantity: numeric({ precision: 18, scale: 6, mode: 'number' }).notNull().default(0),
    /** Preço de uma unidade inteira (referência até a Fase 2 buscar cotações). */
    unitPrice: money().notNull(),
    minFraction: numeric({ precision: 10, scale: 4, mode: 'number' }).notNull().default(1),
    unitLabel: text().notNull().default('cota'),
    priceUpdatedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique('portfolio_positions_plan_slot_key').on(t.planId, t.slot)],
).enableRLS();

export const loans = pgTable(
  'loans',
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    goalId: uuid()
      .notNull()
      .references(() => goals.id, { onDelete: 'cascade' }),
    principal: money().notNull(),
    monthlyRate: numeric({ precision: 10, scale: 8, mode: 'number' }).notNull(),
    installments: integer().notNull(),
    installment: money().notNull(),
    /** Custos mensais do bem financiado (seguro, impostos, manutenção). */
    monthlyCosts: money().notNull().default(0),
    /** Saldo devedor na última atualização. Amortizações do app são descontadas por cima. */
    balance: money().notNull(),
    startMonth: date({ mode: 'string' }),
    status: loanStatus().notNull().default('planned'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique('loans_plan_key').on(t.planId)],
).enableRLS();

/** Cache diário de dados de mercado (Fase 2). plan_id nulo = dado público (Selic, CDI, cotações). */
export const marketSnapshots = pgTable(
  'market_snapshots',
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid().references(() => plans.id, { onDelete: 'cascade' }),
    kind: marketSnapshotKind().notNull(),
    key: text().notNull(),
    value: numeric({ precision: 18, scale: 6, mode: 'number' }).notNull(),
    change30d: numeric({ precision: 10, scale: 6, mode: 'number' }),
    source: text().notNull(),
    referenceDate: date({ mode: 'string' }).notNull(),
    payload: jsonb(),
    fetchedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('market_snapshots_key').on(t.planId, t.kind, t.key, t.referenceDate).nullsNotDistinct(),
  ],
).enableRLS();

/** Dicas do mês geradas pelo motor (Fase 2). */
export const monthlyTips = pgTable(
  'monthly_tips',
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    referenceMonth: date({ mode: 'string' }).notNull(),
    incomeId: uuid().references(() => incomes.id, { onDelete: 'set null' }),
    tips: jsonb().notNull(),
    summary: text().notNull(),
    aiText: text(),
    snapshotDate: date({ mode: 'string' }),
    createdAt: createdAt(),
  },
  (t) => [index('monthly_tips_plan_month_idx').on(t.planId, t.referenceMonth)],
).enableRLS();

export type PlanRow = typeof plans.$inferSelect;
export type IncomeSourceRow = typeof incomeSources.$inferSelect;
export type AllocationRuleRow = typeof allocationRules.$inferSelect;
export type GoalRow = typeof goals.$inferSelect;
export type IncomeRow = typeof incomes.$inferSelect;
export type AllocationRow = typeof allocations.$inferSelect;
export type PortfolioPositionRow = typeof portfolioPositions.$inferSelect;
export type LoanRow = typeof loans.$inferSelect;
export type MarketSnapshotRow = typeof marketSnapshots.$inferSelect;
