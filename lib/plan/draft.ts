import { z } from 'zod';
import { percentOf } from '../engine/allocate';
import type { Cents } from '../engine/types';
import { formatBRL } from '../format';

/*
 * Rascunho do plano: o contrato único para criar e editar o plano.
 * As perguntas iniciais, a tela Plano e (no futuro) o assistente de IA produzem um
 * PlanDraft; o servidor valida com `planDraftSchema` e grava com `savePlanDraft`.
 * Dinheiro em centavos, taxas como fração. Itens sem `id` são novos.
 */

const MAX_CENTS = 100_000_000_000; // R$ 1 bilhão

const cents = z
  .number({ error: 'Informe um valor.' })
  .int('Use no máximo duas casas decimais.')
  .min(0, 'O valor não pode ser negativo.')
  .max(MAX_CENTS, 'Valor alto demais.');
const positiveCents = cents.min(1, 'Informe um valor maior que zero.');
const rowId = z.uuid().optional();
const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês inválido.');
const itemName = (message: string) => z.string().trim().min(1, message).max(40, 'Use até 40 caracteres.');

export const incomeSourceSchema = z.object({
  id: rowId,
  name: itemName('Dê um nome a essa renda.'),
  amount: positiveCents,
});

export const expenseSchema = z.discriminatedUnion('mode', [
  z.object({
    id: rowId,
    name: itemName('Dê um nome ao gasto.'),
    mode: z.literal('fixed'),
    amount: positiveCents,
    /** Acompanhar: a pessoa informa quanto gastou de verdade no mês. */
    tracked: z.boolean().optional(),
  }),
  z.object({
    id: rowId,
    name: itemName('Dê um nome ao gasto.'),
    mode: z.literal('percent'),
    percentBp: z
      .number({ error: 'Informe a porcentagem.' })
      .int('Use no máximo duas casas decimais.')
      .min(1, 'Informe uma porcentagem maior que zero.')
      .max(10_000, 'Use no máximo 100%.'),
    /** Acompanhar: a pessoa informa quanto gastou de verdade no mês. */
    tracked: z.boolean().optional(),
  }),
  /** Conta anual (IPVA, seguro): o app junta um pouco por mês até o mês do vencimento. */
  z.object({
    id: rowId,
    name: itemName('Dê um nome ao gasto.'),
    mode: z.literal('annual'),
    annualAmount: positiveCents,
    dueMonth: z
      .number({ error: 'Escolha o mês do vencimento.' })
      .int('Escolha o mês do vencimento.')
      .min(1, 'Escolha o mês do vencimento.')
      .max(12, 'Escolha o mês do vencimento.'),
  }),
]);

export const emergencyFundSchema = z.object({
  /** Quanto já tinha guardado antes do app. */
  saved: cents,
  target: cents,
  /** Alvo maior depois que o financiamento começar (null = não muda). */
  targetAfterLoan: cents.nullable(),
  /** Quanto vai para a reserva por mês. */
  monthly: cents,
});

export const PORTFOLIO_SLOTS = ['cash', 'reits', 'equities', 'international'] as const;

const portfolioPartSchema = z.object({
  slot: z.enum(PORTFOLIO_SLOTS),
  label: itemName('Dê um nome à parte.'),
  ticker: z.string().trim().min(1, 'Informe o ativo.').max(20, 'Use até 20 caracteres.'),
  targetBp: z.number().int().min(0).max(10_000),
  /** Quantidade que já tinha antes do app. */
  quantity: z.number({ error: 'Informe a quantidade.' }).min(0, 'A quantidade não pode ser negativa.').max(1_000_000_000),
  unitPrice: positiveCents,
  minFraction: z.number().positive().max(1),
  unitLabel: z.enum(['cota', 'título']),
});

/** Como investir o aporte: tudo na parte mais atrasada (método) ou dividido pelas porcentagens. */
export const PORTFOLIO_MODES = ['rebalance', 'split'] as const;

export const portfolioSchema = z
  .object({
    monthly: cents,
    mode: z.enum(PORTFOLIO_MODES),
    parts: z.array(portfolioPartSchema).length(4, 'A carteira tem 4 partes.'),
  })
  .superRefine((portfolio, ctx) => {
    if (new Set(portfolio.parts.map((part) => part.slot)).size !== PORTFOLIO_SLOTS.length) {
      ctx.addIssue({ code: 'custom', message: 'A carteira precisa das 4 partes.', path: ['parts'] });
    }
    const total = portfolio.parts.reduce((sum, part) => sum + part.targetBp, 0);
    if (total !== 10_000) {
      ctx.addIssue({
        code: 'custom',
        message: `As partes precisam somar 100% (hoje somam ${(total / 100).toLocaleString('pt-BR')}%).`,
        path: ['parts'],
      });
    }
  });

const loanTerms = {
  /** Valor financiado. */
  principal: positiveCents,
  /** Taxa mensal como fração (0.0197 = 1,97% a.m.). */
  monthlyRate: z.number({ error: 'Informe a taxa.' }).min(0, 'A taxa não pode ser negativa.').max(0.2, 'Taxa alta demais.'),
  installments: z.number({ error: 'Informe as parcelas.' }).int().min(1, 'Informe as parcelas.').max(600),
  installment: positiveCents,
  /** Custos mensais do bem financiado (seguro, impostos, manutenção). */
  monthlyCosts: cents,
  startMonth: yearMonth.nullable(),
};

export const loanSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('planned'), ...loanTerms }),
  /** Já começou: `balance` é o saldo devedor de hoje (zero = quitado). */
  z.object({ status: z.literal('active'), ...loanTerms, balance: cents }),
]);

export const goalSchema = z.discriminatedUnion('kind', [
  z.object({
    id: rowId,
    kind: z.literal('savings'),
    name: itemName('Dê um nome à meta.'),
    target: positiveCents,
    /** Quanto já tinha guardado antes do app. */
    saved: cents,
    plannedEnd: yearMonth.nullable(),
  }),
  z.object({
    id: rowId,
    kind: z.literal('loan_payoff'),
    name: itemName('Dê um nome à meta.'),
    saved: cents,
    plannedEnd: yearMonth.nullable(),
    loan: loanSchema,
  }),
]);

export const settingsSchema = z.object({
  /** A partir deste dia, a entrada conta para o mês seguinte. */
  monthTurnDay: z.number().int().min(1, 'Use um dia de 1 a 31.').max(31, 'Use um dia de 1 a 31.'),
  /** Rendimento líquido mensal estimado das metas (fração). */
  goalMonthlyYield: z.number().min(0, 'O rendimento não pode ser negativo.').max(0.05, 'Rendimento alto demais.'),
  /** Dia em que o salário costuma cair (null = não informado). Usado nos lembretes. */
  payday: z.number().int().min(1, 'Use um dia de 1 a 31.').max(31, 'Use um dia de 1 a 31.').nullable().optional(),
});

/** Seções do plano: cada uma é salva de uma vez na tela Plano. */
export const planSectionSchemas = {
  incomeSources: z.array(incomeSourceSchema).min(1, 'Cadastre pelo menos uma renda.').max(10, 'Use no máximo 10 rendas.'),
  expenses: z.array(expenseSchema).max(30, 'Use no máximo 30 gastos.'),
  emergencyFund: emergencyFundSchema,
  portfolio: portfolioSchema,
  goals: z.array(goalSchema).max(20, 'Use no máximo 20 metas.'),
  settings: settingsSchema,
};

const planDraftObject = z.object(planSectionSchemas);

export type PlanDraft = z.infer<typeof planDraftObject>;
export type PlanSection = keyof PlanDraft;
export type IncomeSourceDraft = PlanDraft['incomeSources'][number];
export type ExpenseDraft = PlanDraft['expenses'][number];
export type GoalDraft = PlanDraft['goals'][number];
export type LoanDraft = Extract<GoalDraft, { kind: 'loan_payoff' }>['loan'];
export type PortfolioPartDraft = PlanDraft['portfolio']['parts'][number];

export const PLAN_SECTIONS = Object.keys(planSectionSchemas) as PlanSection[];

export interface DraftBudget {
  income: Cents;
  expenses: Cents;
  emergencyFund: Cents;
  portfolio: Cents;
  /** O que sobra para as metas num mês de salário (negativo = falta dinheiro). */
  goals: Cents;
}

/** Renda mensal: soma das rendas cadastradas. */
export function draftMonthlyIncome(draft: Pick<PlanDraft, 'incomeSources'>): Cents {
  return draft.incomeSources.reduce((sum, source) => sum + source.amount, 0);
}

/**
 * Valor mensal de um gasto: o em porcentagem é calculado sobre a renda do mês; a conta
 * anual entra como 1/12 do valor (num mês típico).
 */
export function expenseMonthlyAmount(expense: ExpenseDraft, monthlyIncome: Cents): Cents {
  switch (expense.mode) {
    case 'fixed':
      return expense.amount;
    case 'percent':
      return percentOf(monthlyIncome, expense.percentBp);
    case 'annual':
      return Math.ceil(expense.annualAmount / 12);
  }
}

export function draftBudget(draft: Pick<PlanDraft, 'incomeSources' | 'expenses' | 'emergencyFund' | 'portfolio'>): DraftBudget {
  const income = draftMonthlyIncome(draft);
  const expenses = draft.expenses.reduce((sum, expense) => sum + expenseMonthlyAmount(expense, income), 0);
  const emergencyFund = draft.emergencyFund.monthly;
  const portfolio = draft.portfolio.monthly;
  return { income, expenses, emergencyFund, portfolio, goals: income - expenses - emergencyFund - portfolio };
}

/** Saldo devedor de referência: o de hoje se já começou, o valor financiado se ainda vai começar. */
export function loanReferenceBalance(loan: LoanDraft): Cents {
  return loan.status === 'active' ? loan.balance : loan.principal;
}

export interface PlanIssue {
  message: string;
  path: Array<string | number>;
}

function duplicatedIds(items: ReadonlyArray<{ id?: string | undefined }>): boolean {
  const ids = items.map((item) => item.id).filter((id): id is string => id !== undefined);
  return new Set(ids).size !== ids.length;
}

/** Regras que cruzam seções. Vazio = plano consistente. */
export function planIssues(draft: PlanDraft): PlanIssue[] {
  const issues: PlanIssue[] = [];

  const budget = draftBudget(draft);
  if (budget.goals < 0) {
    issues.push({
      message: `Gastos, reserva e carteira passam da renda em ${formatBRL(-budget.goals)} por mês.`,
      path: [],
    });
  }

  const loanGoals = draft.goals.filter((goal) => goal.kind === 'loan_payoff');
  if (loanGoals.length > 1) {
    issues.push({ message: 'Por enquanto, o plano aceita um financiamento por vez.', path: ['goals'] });
  }

  draft.goals.forEach((goal, index) => {
    if (goal.kind !== 'loan_payoff') return;
    const interest = Math.round(loanReferenceBalance(goal.loan) * goal.loan.monthlyRate);
    if (goal.loan.installment <= interest) {
      issues.push({
        message: `A parcela não cobre os juros do mês (${formatBRL(interest)}): a dívida nunca acabaria.`,
        path: ['goals', index, 'loan', 'installment'],
      });
    }
  });

  for (const section of ['incomeSources', 'expenses', 'goals'] as const) {
    if (duplicatedIds(draft[section])) issues.push({ message: 'Há itens repetidos na lista.', path: [section] });
  }

  return issues;
}

/** Validação completa do plano: formato de cada seção + regras entre seções. */
export const planDraftSchema = planDraftObject.superRefine((draft, ctx) => {
  for (const issue of planIssues(draft)) ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
});
