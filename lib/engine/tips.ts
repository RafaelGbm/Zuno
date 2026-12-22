import { formatBRL, formatMonthShort, formatPercent, monthName } from '../format';
import { addMonths, monthsBetween, parseYearMonth } from './calendar';
import {
  annualToMonthly,
  bestAvailable,
  compareFixedIncome,
  DEFAULT_FIXED_INCOME_OPTIONS,
  FIXED_INCOME_LABELS,
  type FixedIncomeOptions,
  type FixedIncomeProduct,
  type FixedIncomeQuote,
  LCI_LCA_MIN_MONTHS,
  type MarketRates,
  projectSavings,
  type SavingsProjection,
} from './fixed-income';
import { simulateLoan } from './loan';
import { OPPORTUNITY_DROP } from './portfolio';
import type { MonthSpending } from './spending';
import type {
  Cents,
  Destination,
  Goal,
  LoanState,
  PortfolioChange,
  PortfolioMode,
  PortfolioSuggestion,
  YearMonth,
} from './types';

/*
 * Dicas do mês: para cada parte da divisão, onde colocar o dinheiro, seguindo o método do
 * Primo Rico. Puro: taxas, cotações e o mês entram por parâmetro. A IA, no futuro, só
 * reescreve o texto (`why`); destino, produto e valor são sempre daqui.
 */

export type TipRule =
  | 'reserve_first'
  | 'dated_money'
  | 'debt_first'
  | 'portfolio_quarters'
  | 'opportunity'
  | 'extra_income'
  | 'spend_well'
  | 'discipline';

/** Tag de cada regra, como aparece na tela. */
export const TIP_RULE_LABELS: Record<TipRule, string> = {
  reserve_first: 'Reserva primeiro',
  dated_money: 'Dinheiro com data',
  debt_first: 'Dívida cara primeiro',
  portfolio_quarters: 'Carteira em 4 partes',
  opportunity: 'Caixa para oportunidades',
  extra_income: 'Renda extra',
  spend_well: 'Gastar bem',
  discipline: 'Longo prazo',
};

export const TIPS_DISCLAIMER = 'Sugestões automáticas baseadas no seu plano. Não é recomendação de investimento.';

/** Meta com prazo menor que isso fica em liquidez diária. */
export const DAILY_LIQUIDITY_MONTHS = 9;

/** Prazo usado para comparar produtos quando não há data (reserva, dinheiro do financiamento). */
const OPEN_HORIZON_DAYS = 365;

export type TipDestination = Extract<Destination, 'emergency_fund' | 'goal' | 'portfolio' | 'loan_amortization'>;

export type TipDetail =
  | {
      kind: 'fixed_income';
      /** Prazo usado na comparação. */
      days: number;
      /** Valor usado na comparação (o desta dica). */
      amount: Cents;
      quotes: FixedIncomeQuote[];
      chosen: FixedIncomeProduct;
      /** Quanto a meta terá na data, com o produto escolhido (só metas com data). */
      projection: (SavingsProjection & { until: YearMonth }) | null;
    }
  | {
      kind: 'debt';
      loanMonthlyRate: number;
      /** Rendimento líquido mensal da melhor renda fixa com liquidez. */
      investMonthlyRate: number;
      /** Meses a menos de financiamento graças a esta amortização. */
      monthsCut: number | null;
      interestSaved: Cents | null;
    }
  | { kind: 'portfolio'; suggestion: TipPortfolio; change30d: number | null };

export interface Tip {
  /** Chave estável (regra + destino), boa para listas. */
  id: string;
  rule: TipRule;
  destination: TipDestination;
  /** Nome do destino: "Reserva de emergência", nome da meta, "Carteira · Ações". */
  label: string;
  /** Produto sugerido, ex.: "Tesouro Selic ou CDB com liquidez diária". */
  product: string;
  amount: Cents;
  /** O porquê, em uma frase. */
  why: string;
  /** Cálculo por trás da dica (null sem dados de mercado). */
  detail: TipDetail | null;
}

export interface TipNote {
  rule: TipRule;
  text: string;
}

export interface MonthlyTips {
  tips: Tip[];
  notes: TipNote[];
}

/** O que a dica usa da sugestão da carteira (o banco guarda só isto em cada linha). */
export type TipPortfolio = Pick<
  PortfolioSuggestion,
  'slot' | 'pick' | 'label' | 'ticker' | 'unitLabel' | 'mode' | 'quantity' | 'spend' | 'reason'
>;

/** Uma linha da divisão do mês (o checklist já traz a sugestão da carteira). */
export interface TipLine {
  destination: Destination;
  amount: Cents;
  label: string;
  goalId: string | null;
  portfolio: TipPortfolio | null;
}

export interface TipGoal extends Pick<Goal, 'id' | 'name' | 'kind' | 'target'> {
  /** Saldo comprometido (já com a divisão do mês). */
  saved: Cents;
  plannedEnd: YearMonth | null;
  projectedMonth: YearMonth | null;
}

export interface TipsInput {
  month: YearMonth;
  /** Divisão do mês (todas as entradas do mês). */
  lines: TipLine[];
  goals: TipGoal[];
  /** Reserva já com a divisão do mês. */
  emergency: { balance: Cents; target: Cents };
  loan: LoanState | null;
  /** Quanto vai para as metas num mês cheio (para projetar até a data). */
  monthlyGoalContribution: Cents;
  /** null = sem dados de mercado: as dicas saem sem números de rendimento. */
  rates: MarketRates | null;
  portfolioMode: PortfolioMode;
  /** Variação em 30 dias das partes de renda variável (vazio sem cotações). */
  portfolioChanges: Array<PortfolioChange & { ticker: string }>;
  /** Renda extra recebida no mês. */
  extraIncome: Cents;
  fixedIncome?: FixedIncomeOptions;
  /** Gasto real do mês anterior (só os gastos acompanhados). */
  previousSpending?: MonthSpending | null;
}

const DAILY_LIQUIDITY_PRODUCTS: readonly FixedIncomeProduct[] = ['tesouro_selic', 'cdb', 'savings'];
const DATED_PRODUCTS: readonly FixedIncomeProduct[] = ['tesouro_selic', 'cdb', 'lci_lca', 'savings'];

/** Agrupa as linhas do mês por destino (duas entradas no mês viram uma dica só). */
function groupLines(lines: TipLine[]): TipLine[] {
  const groups = new Map<string, TipLine>();
  for (const line of lines) {
    const key = `${line.destination}:${line.goalId ?? ''}:${line.portfolio?.slot ?? line.label}`;
    const group = groups.get(key);
    if (group) {
      group.amount += line.amount;
      // A sugestão da carteira que vale é a da entrada mais recente.
      if (line.portfolio) group.portfolio = line.portfolio;
    } else {
      groups.set(key, { ...line });
    }
  }
  return [...groups.values()].filter((line) => line.amount > 0);
}

function percentText(rate: number): string {
  return formatPercent(rate, 2);
}

function dailyLiquidityProduct(best: FixedIncomeProduct | null): string {
  return best === 'cdb'
    ? 'CDB com liquidez diária (100% do CDI ou mais, banco com FGC) ou Tesouro Selic'
    : 'Tesouro Selic ou CDB com liquidez diária (100% do CDI ou mais, banco com FGC)';
}

function reserveTip(line: TipLine, input: TipsInput, options: FixedIncomeOptions): Tip {
  const { balance, target } = input.emergency;
  const progress = target > 0 ? Math.min(1, balance / target) : 1;
  const why =
    balance >= target
      ? `Com este valor a reserva chega à meta de ${formatBRL(target)}.`
      : `Reserva em ${formatPercent(progress, 0)} da meta de ${formatBRL(target)}: enquanto não completa, ela vem primeiro.`;

  let detail: TipDetail | null = null;
  let best: FixedIncomeProduct | null = null;
  if (input.rates) {
    const quotes = compareFixedIncome(DAILY_LIQUIDITY_PRODUCTS, line.amount, OPEN_HORIZON_DAYS, input.rates, options);
    best = bestAvailable(quotes.filter((quote) => quote.product !== 'savings'))?.product ?? null;
    if (best) detail = { kind: 'fixed_income', days: OPEN_HORIZON_DAYS, amount: line.amount, quotes, chosen: best, projection: null };
  }

  return {
    id: 'reserve_first:emergency_fund',
    rule: 'reserve_first',
    destination: 'emergency_fund',
    label: line.label,
    product: dailyLiquidityProduct(best),
    amount: line.amount,
    why,
    detail,
  };
}

function datedProduct(product: FixedIncomeProduct, until: YearMonth): string {
  const when = formatMonthShort(until);
  switch (product) {
    case 'lci_lca':
      return `LCI/LCA com vencimento até ${when}`;
    case 'cdb':
      return `CDB com vencimento até ${when} (100% do CDI ou mais, banco com FGC)`;
    case 'tesouro_selic':
      return 'Tesouro Selic';
    case 'savings':
      return 'Poupança';
  }
}

function goalTip(line: TipLine, goal: TipGoal | undefined, input: TipsInput, options: FixedIncomeOptions): Tip {
  const name = goal?.name ?? line.label;
  const base = { id: `dated_money:goal:${line.goalId ?? line.label}`, rule: 'dated_money' as const, destination: 'goal' as const, label: line.label, amount: line.amount };

  // Dinheiro do financiamento planejado: fica líquido até o financiamento começar.
  if (goal?.kind === 'loan_payoff') {
    let detail: TipDetail | null = null;
    let best: FixedIncomeProduct | null = null;
    if (input.rates) {
      const quotes = compareFixedIncome(DAILY_LIQUIDITY_PRODUCTS, line.amount, OPEN_HORIZON_DAYS, input.rates, options);
      best = bestAvailable(quotes.filter((quote) => quote.product !== 'savings'))?.product ?? null;
      if (best) detail = { kind: 'fixed_income', days: OPEN_HORIZON_DAYS, amount: line.amount, quotes, chosen: best, projection: null };
    }
    return {
      ...base,
      product: dailyLiquidityProduct(best),
      why: 'Guardado para amortizar o financiamento quando ele começar: fica com liquidez diária até lá.',
      detail,
    };
  }

  const until = goal?.plannedEnd ?? goal?.projectedMonth ?? null;
  const months = until ? monthsBetween(input.month, until) + 1 : null;
  const dateText = until ? formatMonthShort(until) : null;

  // Sem data ou prazo curto: liquidez diária.
  if (months === null || months < DAILY_LIQUIDITY_MONTHS) {
    let detail: TipDetail | null = null;
    let best: FixedIncomeProduct | null = null;
    if (input.rates) {
      const days = Math.max(30, Math.round((months ?? 12) * 30.4375));
      const quotes = compareFixedIncome(DAILY_LIQUIDITY_PRODUCTS, line.amount, days, input.rates, options);
      best = bestAvailable(quotes.filter((quote) => quote.product !== 'savings'))?.product ?? null;
      if (best) {
        detail = {
          kind: 'fixed_income',
          days,
          amount: line.amount,
          quotes,
          chosen: best,
          projection: until && goal && months ? projectionFor(best, goal, months, until, input, options) : null,
        };
      }
    }
    const why =
      months === null
        ? `A meta ${name} ainda não tem data prevista: dinheiro de meta fica em renda fixa com liquidez diária.`
        : `A meta ${name} é para ${dateText}, daqui a ${months} ${months === 1 ? 'mês' : 'meses'}: com menos de ${DAILY_LIQUIDITY_MONTHS} meses, liquidez diária.`;
    return { ...base, product: dailyLiquidityProduct(best), why, detail };
  }

  // Prazo de 9 meses ou mais: o produto com mais rendimento líquido que vença até a data.
  const days = Math.round(months * 30.4375);
  if (!input.rates || !until || !goal) {
    const product = months >= LCI_LCA_MIN_MONTHS ? `CDB ou LCI/LCA com vencimento até ${dateText}` : `CDB com vencimento até ${dateText}`;
    return {
      ...base,
      product,
      why: `A meta ${name} é para ${dateText}: dinheiro com data não vai para a bolsa. Escolha um título que vença antes dela.`,
      detail: null,
    };
  }

  const quotes = compareFixedIncome(DATED_PRODUCTS, line.amount, days, input.rates, options);
  const best = bestAvailable(quotes.filter((quote) => quote.product !== 'savings')) ?? quotes[0]!;
  const runnerUp = bestAvailable(quotes.filter((quote) => quote.product !== best.product && quote.product !== 'savings'));
  const comparison = runnerUp
    ? ` ${FIXED_INCOME_LABELS[best.product]} rende ${percentText(best.netAnnual)} a.a. líquido no prazo, contra ${percentText(runnerUp.netAnnual)} de ${FIXED_INCOME_LABELS[runnerUp.product]}.`
    : '';

  return {
    ...base,
    product: datedProduct(best.product, until),
    why: `A meta ${name} é para ${dateText}: dinheiro com data fica em renda fixa.${comparison}`,
    detail: {
      kind: 'fixed_income',
      days,
      amount: line.amount,
      quotes,
      chosen: best.product,
      projection: projectionFor(best.product, goal, months, until, input, options),
    },
  };
}

function projectionFor(
  product: FixedIncomeProduct,
  goal: TipGoal,
  months: number,
  until: YearMonth,
  input: TipsInput,
  options: FixedIncomeOptions,
): (SavingsProjection & { until: YearMonth }) | null {
  if (!input.rates || months < 1) return null;
  const projection = projectSavings(
    product,
    { saved: goal.saved, monthly: Math.max(0, input.monthlyGoalContribution), months },
    input.rates,
    options,
  );
  return { ...projection, until };
}

function debtTip(line: TipLine, input: TipsInput, options: FixedIncomeOptions): Tip {
  const loan = input.loan;
  const base = {
    id: 'debt_first:loan_amortization',
    rule: 'debt_first' as const,
    destination: 'loan_amortization' as const,
    label: line.label,
    product: 'Amortização com redução de prazo',
    amount: line.amount,
  };
  if (!loan) {
    return { ...base, why: 'Amortizar com redução de prazo corta os juros que ainda viriam.', detail: null };
  }

  // Meses e juros a menos: o saldo sem esta amortização contra o saldo com ela.
  let monthsCut: number | null = null;
  let interestSaved: Cents | null = null;
  try {
    const startMonth = addMonths(input.month, 1);
    const terms = { monthlyRate: loan.monthlyRate, installment: loan.installment, extraAmortization: 0, startMonth };
    const without = simulateLoan({ ...terms, balance: loan.balance + line.amount });
    const withIt = simulateLoan({ ...terms, balance: loan.balance });
    monthsCut = without.months - withIt.months;
    interestSaved = without.totalInterest - withIt.totalInterest;
  } catch {
    // Parcela que não cobre os juros: fica sem os números.
  }
  const cutText = monthsCut && monthsCut > 0 ? ` Esta amortização tira ${monthsCut} ${monthsCut === 1 ? 'mês' : 'meses'} do financiamento.` : '';

  if (!input.rates) {
    return {
      ...base,
      why: `O financiamento custa ${percentText(loan.monthlyRate)} a.m.: amortizar corta esses juros.${cutText}`,
      detail: null,
    };
  }

  const quotes = compareFixedIncome(['tesouro_selic', 'cdb'], line.amount, OPEN_HORIZON_DAYS, input.rates, options);
  const investMonthlyRate = annualToMonthly(bestAvailable(quotes)?.netAnnual ?? 0);
  const why =
    loan.monthlyRate > investMonthlyRate
      ? `O financiamento custa ${percentText(loan.monthlyRate)} a.m. e a renda fixa rende ${percentText(investMonthlyRate)} a.m. líquido: amortizar vale mais que investir.${cutText}`
      : `A renda fixa rende ${percentText(investMonthlyRate)} a.m. líquido, mais que os ${percentText(loan.monthlyRate)} a.m. do financiamento. Amortizar ainda encurta o prazo, mas vale rever o plano.${cutText}`;

  return { ...base, why, detail: { kind: 'debt', loanMonthlyRate: loan.monthlyRate, investMonthlyRate, monthsCut, interestSaved } };
}

function portfolioTip(line: TipLine, input: TipsInput): Tip {
  const suggestion = line.portfolio;
  if (!suggestion) {
    return {
      id: `portfolio_quarters:portfolio:${line.label}`,
      rule: 'portfolio_quarters',
      destination: 'portfolio',
      label: line.label,
      product: 'Carteira de longo prazo',
      amount: line.amount,
      why: 'Aporte na parte da carteira mais abaixo dos 25%, sem vender nada.',
      detail: null,
    };
  }
  const rule: TipRule = suggestion.pick === 'opportunity' ? 'opportunity' : 'portfolio_quarters';
  const change = input.portfolioChanges.find((item) => item.slot === suggestion.slot)?.change30d ?? null;
  return {
    id: `${rule}:portfolio:${suggestion.slot}`,
    rule,
    destination: 'portfolio',
    label: line.label,
    product: `${suggestion.ticker} (${suggestion.label})`,
    amount: line.amount,
    why: suggestion.reason,
    detail: { kind: 'portfolio', suggestion, change30d: change },
  };
}

const TIP_ORDER: Record<TipRule, number> = {
  reserve_first: 0,
  debt_first: 1,
  dated_money: 2,
  opportunity: 3,
  portfolio_quarters: 4,
  extra_income: 5,
  spend_well: 6,
  discipline: 7,
};

/**
 * Monta as dicas do mês a partir da divisão. Uma dica por destino de investimento
 * (gastos, parcela e custos do financiamento não viram dica), na ordem do método:
 * reserva → dívida → metas → carteira. As notas trazem avisos que não são um valor.
 */
export function buildMonthlyTips(input: TipsInput): MonthlyTips {
  const options = input.fixedIncome ?? DEFAULT_FIXED_INCOME_OPTIONS;
  const goalsById = new Map(input.goals.map((goal) => [goal.id, goal]));
  const tips: Tip[] = [];

  for (const line of groupLines(input.lines)) {
    switch (line.destination) {
      case 'emergency_fund':
        tips.push(reserveTip(line, input, options));
        break;
      case 'goal':
        tips.push(goalTip(line, line.goalId ? goalsById.get(line.goalId) : undefined, input, options));
        break;
      case 'loan_amortization':
        tips.push(debtTip(line, input, options));
        break;
      case 'portfolio':
        tips.push(portfolioTip(line, input));
        break;
      case 'expense':
      case 'loan_installment':
      case 'loan_costs':
        break;
    }
  }
  tips.sort((a, b) => TIP_ORDER[a.rule] - TIP_ORDER[b.rule]);

  return { tips, notes: buildNotes(input, tips) };
}

function buildNotes(input: TipsInput, tips: Tip[]): TipNote[] {
  const notes: TipNote[] = [];
  const reserveComplete = input.emergency.balance >= input.emergency.target;
  const opportunityTaken = tips.some((tip) => tip.rule === 'opportunity');

  const drops = input.portfolioChanges
    .filter((change) => change.slot !== 'cash' && change.change30d <= -OPPORTUNITY_DROP)
    .sort((a, b) => a.change30d - b.change30d);
  const worst = drops[0];
  if (worst && !opportunityTaken) {
    const fell = `${worst.ticker} caiu ${formatPercent(-worst.change30d, 0)} em 30 dias`;
    if (!reserveComplete) {
      notes.push({ rule: 'opportunity', text: `${fell}, mas a reserva ainda não está completa: o aporte segue o plano.` });
    } else if (input.portfolioMode === 'split') {
      notes.push({
        rule: 'opportunity',
        text: `${fell}. No modo "Dividir entre as 4" a divisão não muda; no modo do método, o aporte do mês iria todo para ela.`,
      });
    }
  }

  if (input.extraIncome > 0) {
    const goalTips = tips.filter((tip) => tip.destination === 'goal' || tip.destination === 'loan_amortization');
    const where = goalTips[0] ? ` (${goalTips[0].label})` : '';
    notes.push({
      rule: 'extra_income',
      text: `A renda extra de ${formatBRL(input.extraIncome)} foi para a meta da vez${where}: ela acelera o plano.`,
    });
  }

  notes.push(...spendingNotes(input.previousSpending ?? null));

  if (tips.some((tip) => tip.destination === 'portfolio')) {
    notes.push({
      rule: 'discipline',
      text: 'Aporte todo mês, de preferência no mesmo dia. Queda não é motivo para vender: o plano é de longo prazo.',
    });
  }

  return notes;
}

/**
 * Regra 7 (gastar bem): gasto acompanhado que passou do planejado no mês anterior vira um
 * aviso, sem julgamento.
 */
function spendingNotes(spending: MonthSpending | null): TipNote[] {
  if (!spending) return [];
  const month = monthName(parseYearMonth(spending.month).month);
  return spending.checks
    .filter((check) => check.status === 'over')
    .map((check) => ({
      rule: 'spend_well' as const,
      text: `Em ${month}, ${check.label} passou ${formatBRL(check.over)} do planejado (${formatBRL(check.actual)} de ${formatBRL(check.planned)}). Acontece: vale ficar de olho neste mês ou ajustar o valor no plano.`,
    }));
}

/** Resumo de uma linha, ex.: "3 dicas: Reserva primeiro (R$ 350), Dinheiro com data (R$ 3.500)...". */
export function summarizeTips({ tips }: MonthlyTips): string {
  if (tips.length === 0) return 'Sem dicas neste mês.';
  const parts = tips.map((tip) => `${TIP_RULE_LABELS[tip.rule]} (${formatBRL(tip.amount)})`);
  return `${tips.length} ${tips.length === 1 ? 'dica' : 'dicas'}: ${parts.join(', ')}.`;
}
