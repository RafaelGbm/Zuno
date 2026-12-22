import { monthlyRateFromAnnual } from '../engine/loan';
import type { Cents, PortfolioMode, PortfolioSlot } from '../engine/types';
import { parseBRL } from '../format';
import { centsToInput } from '../money-text';
import {
  type ExpenseDraft,
  type GoalDraft,
  type PlanDraft,
  planDraftSchema,
  type PlanSection,
  planSectionSchemas,
} from './draft';
import { DEFAULT_GOAL_MONTHLY_YIELD, DEFAULT_MONTH_TURN_DAY, PORTFOLIO_SUGGESTION } from './suggestions';

/*
 * Formulário do plano: o rascunho com os campos como texto, do jeito que a pessoa digita
 * ("5.000,00", "10", "1,97"). Puro, para as perguntas iniciais e a tela Plano usarem a
 * mesma conversão e as mesmas mensagens de erro.
 */

export interface IncomeSourceForm {
  key: string;
  id?: string;
  name: string;
  amount: string;
}

export interface ExpenseForm {
  key: string;
  id?: string;
  name: string;
  mode: ExpenseDraft['mode'];
  /** Guardamos todos para a pessoa poder alternar sem perder o que digitou. */
  amount: string;
  percent: string;
  /** Conta anual: valor do ano e mês do vencimento ("1" a "12", vazio = não escolhido). */
  annualAmount: string;
  dueMonth: string;
  /** Acompanhar o gasto real (não vale para conta anual). */
  tracked: boolean;
}

export interface EmergencyFundForm {
  saved: string;
  target: string;
  /** Vazio = a meta não muda quando o financiamento começa. */
  targetAfterLoan: string;
  monthly: string;
}

export interface PortfolioPartForm {
  slot: PortfolioSlot;
  label: string;
  ticker: string;
  percent: string;
  quantity: string;
  unitPrice: string;
  minFraction: number;
  unitLabel: 'cota' | 'título';
}

export interface PortfolioForm {
  monthly: string;
  mode: PortfolioMode;
  parts: PortfolioPartForm[];
}

export type RateUnit = 'month' | 'year';

export interface LoanForm {
  status: 'planned' | 'active';
  principal: string;
  balance: string;
  rate: string;
  rateUnit: RateUnit;
  installments: string;
  installment: string;
  monthlyCosts: string;
  /** "YYYY-MM" (campo de mês do navegador) ou vazio. */
  startMonth: string;
}

export interface GoalForm {
  key: string;
  id?: string;
  kind: GoalDraft['kind'];
  name: string;
  target: string;
  saved: string;
  plannedEnd: string;
  loan: LoanForm;
}

export interface SettingsForm {
  monthTurnDay: string;
  /** Rendimento mensal estimado das metas, em % ao mês. */
  goalYield: string;
  /** Dia do salário (vazio = não informado). */
  payday: string;
}

export interface PlanForm {
  incomeSources: IncomeSourceForm[];
  expenses: ExpenseForm[];
  emergencyFund: EmergencyFundForm;
  portfolio: PortfolioForm;
  goals: GoalForm[];
  settings: SettingsForm;
}

/** Erros por campo, com o caminho completo: "expenses.0.amount". Chave "" = erro geral. */
export type FormErrors = Record<string, string>;

let keyCounter = 0;
/** Chave estável para itens de lista ainda sem id. */
export function newKey(prefix: string): string {
  keyCounter += 1;
  return `${prefix}-${keyCounter}`;
}

// ---------- texto ⇄ número ----------

const decimalFormat = (maximumFractionDigits: number) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits, useGrouping: false });

/** "0,05" / "0.05" / "1.234,5" → número. Vazio ou inválido → undefined. */
export function parseDecimal(input: string): number | undefined {
  const cleaned = input.replace(/\s|%/g, '');
  if (cleaned === '') return undefined;
  const normalized = cleaned.includes(',') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return undefined;
  return Number(normalized);
}

/** "10" → 1000 bp; "2,5" → 250 bp. */
export function parsePercentBp(input: string): number | undefined {
  const value = parseDecimal(input);
  return value === undefined ? undefined : Math.round(value * 100);
}

export function bpToInput(bp: number): string {
  return decimalFormat(2).format(bp / 100);
}

/** Dinheiro obrigatório: vazio ou inválido vira undefined (o schema mostra "Informe um valor."). */
function requiredMoney(input: string): Cents | undefined {
  return parseBRL(input) ?? undefined;
}

/** Dinheiro opcional: vazio vale zero. */
function optionalMoney(input: string): Cents | undefined {
  return input.trim() === '' ? 0 : (parseBRL(input) ?? undefined);
}

/** Zero vira campo vazio (fica o placeholder), o resto vira "1.234,56". */
function optionalMoneyInput(cents: Cents): string {
  return cents === 0 ? '' : centsToInput(cents);
}

/** Taxa digitada em % (ao mês ou ao ano) → fração mensal. */
export function parseMonthlyRate(input: string, unit: RateUnit): number | undefined {
  const percent = parseDecimal(input);
  if (percent === undefined) return undefined;
  const fraction = percent / 100;
  const monthly = unit === 'month' ? fraction : monthlyRateFromAnnual(fraction);
  return Number(monthly.toFixed(8));
}

export function monthlyRateToInput(rate: number): string {
  return decimalFormat(4).format(rate * 100);
}

// ---------- rascunho → formulário ----------

export function emptyLoanForm(): LoanForm {
  return {
    status: 'planned',
    principal: '',
    balance: '',
    rate: '',
    rateUnit: 'month',
    installments: '',
    installment: '',
    monthlyCosts: '',
    startMonth: '',
  };
}

function goalToForm(goal: GoalDraft): GoalForm {
  const base = {
    key: goal.id ?? newKey('meta'),
    id: goal.id,
    name: goal.name,
    saved: optionalMoneyInput(goal.saved),
    plannedEnd: goal.plannedEnd ?? '',
  };
  if (goal.kind === 'savings') {
    return { ...base, kind: 'savings', target: centsToInput(goal.target), loan: emptyLoanForm() };
  }
  const { loan } = goal;
  return {
    ...base,
    kind: 'loan_payoff',
    target: '',
    loan: {
      status: loan.status,
      principal: centsToInput(loan.principal),
      balance: loan.status === 'active' ? centsToInput(loan.balance) : '',
      rate: monthlyRateToInput(loan.monthlyRate),
      rateUnit: 'month',
      installments: String(loan.installments),
      installment: centsToInput(loan.installment),
      monthlyCosts: optionalMoneyInput(loan.monthlyCosts),
      startMonth: loan.startMonth ?? '',
    },
  };
}

export function toPlanForm(draft: PlanDraft): PlanForm {
  return {
    incomeSources: draft.incomeSources.map((source) => ({
      key: source.id ?? newKey('renda'),
      id: source.id,
      name: source.name,
      amount: centsToInput(source.amount),
    })),
    expenses: draft.expenses.map((expense) => ({
      key: expense.id ?? newKey('gasto'),
      id: expense.id,
      name: expense.name,
      mode: expense.mode,
      amount: expense.mode === 'fixed' ? centsToInput(expense.amount) : '',
      percent: expense.mode === 'percent' ? bpToInput(expense.percentBp) : '',
      annualAmount: expense.mode === 'annual' ? centsToInput(expense.annualAmount) : '',
      dueMonth: expense.mode === 'annual' ? String(expense.dueMonth) : '',
      tracked: expense.mode !== 'annual' && (expense.tracked ?? false),
    })),
    emergencyFund: {
      saved: optionalMoneyInput(draft.emergencyFund.saved),
      target: optionalMoneyInput(draft.emergencyFund.target),
      targetAfterLoan: draft.emergencyFund.targetAfterLoan === null ? '' : centsToInput(draft.emergencyFund.targetAfterLoan),
      monthly: optionalMoneyInput(draft.emergencyFund.monthly),
    },
    portfolio: {
      monthly: optionalMoneyInput(draft.portfolio.monthly),
      mode: draft.portfolio.mode,
      parts: draft.portfolio.parts.map((part) => ({
        slot: part.slot,
        label: part.label,
        ticker: part.ticker,
        percent: bpToInput(part.targetBp),
        quantity: part.quantity === 0 ? '' : decimalFormat(6).format(part.quantity),
        unitPrice: centsToInput(part.unitPrice),
        minFraction: part.minFraction,
        unitLabel: part.unitLabel,
      })),
    },
    goals: draft.goals.map(goalToForm),
    settings: {
      monthTurnDay: String(draft.settings.monthTurnDay),
      goalYield: monthlyRateToInput(draft.settings.goalMonthlyYield),
      payday: draft.settings.payday == null ? '' : String(draft.settings.payday),
    },
  };
}

/** Formulário em branco das perguntas iniciais: carteira sugerida em 4 partes iguais, o resto vazio. */
export function startingPlanForm(): PlanForm {
  return toPlanForm({
    incomeSources: [{ name: '', amount: 0 }],
    expenses: [],
    emergencyFund: { saved: 0, target: 0, targetAfterLoan: null, monthly: 0 },
    portfolio: {
      monthly: 0,
      mode: 'rebalance',
      parts: PORTFOLIO_SUGGESTION.map((part) => ({ ...part, targetBp: 2_500, quantity: 0 })),
    },
    goals: [],
    settings: { monthTurnDay: DEFAULT_MONTH_TURN_DAY, goalMonthlyYield: DEFAULT_GOAL_MONTHLY_YIELD },
  });
}

// ---------- formulário → rascunho (candidato, ainda não validado) ----------

function goalCandidate(goal: GoalForm) {
  const base = {
    ...(goal.id ? { id: goal.id } : {}),
    name: goal.name,
    saved: optionalMoney(goal.saved),
    plannedEnd: goal.plannedEnd === '' ? null : goal.plannedEnd,
  };
  if (goal.kind === 'savings') return { ...base, kind: 'savings' as const, target: requiredMoney(goal.target) };

  const { loan } = goal;
  const terms = {
    principal: requiredMoney(loan.principal),
    monthlyRate: parseMonthlyRate(loan.rate, loan.rateUnit),
    installments: loan.installments.trim() === '' ? undefined : Number(loan.installments),
    installment: requiredMoney(loan.installment),
    monthlyCosts: optionalMoney(loan.monthlyCosts),
    startMonth: loan.startMonth === '' ? null : loan.startMonth,
  };
  return {
    ...base,
    kind: 'loan_payoff' as const,
    loan:
      loan.status === 'active'
        ? { status: 'active' as const, ...terms, balance: requiredMoney(loan.balance) }
        : { status: 'planned' as const, ...terms },
  };
}

const sectionCandidates = {
  incomeSources: (form: IncomeSourceForm[]) =>
    form.map((source) => ({ ...(source.id ? { id: source.id } : {}), name: source.name, amount: requiredMoney(source.amount) })),
  expenses: (form: ExpenseForm[]) =>
    form.map((expense) => {
      const base = { ...(expense.id ? { id: expense.id } : {}), name: expense.name };
      switch (expense.mode) {
        case 'fixed':
          return { ...base, mode: 'fixed' as const, amount: requiredMoney(expense.amount), tracked: expense.tracked };
        case 'percent':
          return { ...base, mode: 'percent' as const, percentBp: parsePercentBp(expense.percent), tracked: expense.tracked };
        case 'annual':
          return {
            ...base,
            mode: 'annual' as const,
            annualAmount: requiredMoney(expense.annualAmount),
            dueMonth: expense.dueMonth.trim() === '' ? undefined : Number(expense.dueMonth),
          };
      }
    }),
  emergencyFund: (form: EmergencyFundForm) => ({
    saved: optionalMoney(form.saved),
    target: optionalMoney(form.target),
    targetAfterLoan: form.targetAfterLoan.trim() === '' ? null : requiredMoney(form.targetAfterLoan),
    monthly: optionalMoney(form.monthly),
  }),
  portfolio: (form: PortfolioForm) => ({
    monthly: optionalMoney(form.monthly),
    mode: form.mode,
    parts: form.parts.map((part) => ({
      slot: part.slot,
      label: part.label,
      ticker: part.ticker,
      targetBp: parsePercentBp(part.percent),
      quantity: part.quantity.trim() === '' ? 0 : parseDecimal(part.quantity),
      unitPrice: requiredMoney(part.unitPrice),
      minFraction: part.minFraction,
      unitLabel: part.unitLabel,
    })),
  }),
  goals: (form: GoalForm[]) => form.map(goalCandidate),
  settings: (form: SettingsForm) => {
    const yieldPercent = parseDecimal(form.goalYield);
    return {
      monthTurnDay: form.monthTurnDay.trim() === '' ? undefined : Number(form.monthTurnDay),
      goalMonthlyYield: yieldPercent === undefined ? undefined : Number((yieldPercent / 100).toFixed(8)),
      payday: form.payday.trim() === '' ? null : Number(form.payday),
    };
  },
} satisfies { [K in PlanSection]: (form: PlanForm[K]) => unknown };

function toErrors(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>, prefix: string[] = []): FormErrors {
  const errors: FormErrors = {};
  for (const issue of issues) {
    const key = [...prefix, ...issue.path.map(String)].join('.');
    errors[key] ??= issue.message;
  }
  return errors;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: FormErrors };

/** Converte e valida uma seção. Erros com o caminho completo ("goals.0.target"). */
export function parsePlanSection<K extends PlanSection>(section: K, form: PlanForm[K]): ParseResult<PlanDraft[K]> {
  const candidate = (sectionCandidates[section] as (value: PlanForm[K]) => unknown)(form);
  const result = planSectionSchemas[section].safeParse(candidate);
  if (result.success) return { ok: true, value: result.data as PlanDraft[K] };
  return { ok: false, errors: toErrors(result.error.issues, [section]) };
}

/** Converte e valida o plano inteiro, incluindo as regras entre seções. */
export function parsePlanForm(form: PlanForm): ParseResult<PlanDraft> {
  const candidate = Object.fromEntries(
    (Object.keys(sectionCandidates) as PlanSection[]).map((section) => [
      section,
      (sectionCandidates[section] as (value: unknown) => unknown)(form[section]),
    ]),
  );
  const result = planDraftSchema.safeParse(candidate);
  return result.success ? { ok: true, value: result.data } : { ok: false, errors: toErrors(result.error.issues) };
}

/**
 * Converte uma seção e valida o plano inteiro com ela no lugar (tela Plano): pega também as
 * regras entre seções, como "passa da renda". Erros de outras seções viram erro geral.
 */
export function parseSectionInPlan<K extends PlanSection>(
  section: K,
  form: PlanForm[K],
  draft: PlanDraft,
): ParseResult<PlanDraft[K]> {
  const parsed = parsePlanSection(section, form);
  if (!parsed.ok) return parsed;
  const result = planDraftSchema.safeParse({ ...draft, [section]: parsed.value });
  if (result.success) return parsed;

  const errors: FormErrors = {};
  for (const [key, message] of Object.entries(toErrors(result.error.issues))) {
    const own = key === section || key.startsWith(`${section}.`);
    errors[own ? key : ''] ??= message;
  }
  return { ok: false, errors };
}

/** Primeira mensagem de erro de uma seção (ou geral), para o aviso no topo. */
export function firstError(errors: FormErrors, section?: PlanSection): string | null {
  const entry = Object.entries(errors).find(([key]) => section === undefined || key === section || key.startsWith(`${section}.`) || key === '');
  return entry?.[1] ?? null;
}
