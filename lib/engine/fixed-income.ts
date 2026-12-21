import type { Cents } from './types';

/*
 * Renda fixa: rendimento líquido (IR, IOF e custódia) de Tesouro Selic, CDB, LCI/LCA e
 * poupança para um valor e um prazo. Puro: as taxas entram por parâmetro.
 *
 * Aproximações (servem para comparar produtos, não para extrato):
 * - prazo em dias corridos e capitalização em base 365 (o mercado usa 252 dias úteis);
 * - Tesouro Selic rende a Selic (sem o pequeno ágio/deságio do título);
 * - poupança sem a TR.
 */

/** Taxas de mercado como fração ao ano (0.1375 = 13,75% a.a.). */
export interface MarketRates {
  /** Meta Selic definida pelo Copom. */
  selicAnnual: number;
  /** CDI anualizado. */
  cdiAnnual: number;
  /** IPCA acumulado em 12 meses (null se não houver o dado). */
  ipca12m: number | null;
}

export type FixedIncomeProduct = 'tesouro_selic' | 'cdb' | 'lci_lca' | 'savings';

export const FIXED_INCOME_LABELS: Record<FixedIncomeProduct, string> = {
  tesouro_selic: 'Tesouro Selic',
  cdb: 'CDB',
  lci_lca: 'LCI/LCA',
  savings: 'Poupança',
};

/** IR regressivo da renda fixa, pelo tempo aplicado (dias corridos). */
export function incomeTaxRate(days: number): number {
  if (days <= 180) return 0.225;
  if (days <= 360) return 0.2;
  if (days <= 720) return 0.175;
  return 0.15;
}

/** IOF regressivo sobre o rendimento, do 1º ao 29º dia (a partir do 30º é zero). */
const IOF_TABLE = [
  0.96, 0.93, 0.9, 0.86, 0.83, 0.8, 0.76, 0.73, 0.7, 0.66, 0.63, 0.6, 0.56, 0.53, 0.5, 0.46, 0.43, 0.4, 0.36,
  0.33, 0.3, 0.26, 0.23, 0.2, 0.16, 0.13, 0.1, 0.06, 0.03,
] as const;

export function iofRate(days: number): number {
  if (days >= 30) return 0;
  if (days < 1) return 1;
  return IOF_TABLE[Math.floor(days) - 1] ?? 0;
}

/** Custódia da B3 no Tesouro Selic: 0,20% a.a. só sobre o que passar de R$ 10 mil. */
export const TESOURO_SELIC_CUSTODY = { annualRate: 0.002, exemptUpTo: 1_000_000 } as const;

/** Prazo mínimo usado para LCI/LCA: LCI tem carência de 12 meses e LCA de 9; vale a maior. */
export const LCI_LCA_MIN_MONTHS = 12;

/** Poupança: 0,5% a.m. com a Selic acima de 8,5% a.a.; senão, 70% da Selic (sem a TR). */
export function savingsAnnualRate(selicAnnual: number): number {
  return selicAnnual > 0.085 ? 1.005 ** 12 - 1 : selicAnnual * 0.7;
}

export interface FixedIncomeOptions {
  /** % do CDI do CDB (1 = 100%). */
  cdbPercentOfCdi: number;
  /** % do CDI da LCI/LCA (0.9 = 90%). */
  lciPercentOfCdi: number;
}

export const DEFAULT_FIXED_INCOME_OPTIONS: FixedIncomeOptions = { cdbPercentOfCdi: 1, lciPercentOfCdi: 0.9 };

/** Taxa bruta ao ano de cada produto. */
export function grossAnnualRate(product: FixedIncomeProduct, rates: MarketRates, options = DEFAULT_FIXED_INCOME_OPTIONS): number {
  switch (product) {
    case 'tesouro_selic':
      return rates.selicAnnual;
    case 'cdb':
      return rates.cdiAnnual * options.cdbPercentOfCdi;
    case 'lci_lca':
      return rates.cdiAnnual * options.lciPercentOfCdi;
    case 'savings':
      return savingsAnnualRate(rates.selicAnnual);
  }
}

/** Produto isento de IR e IOF para pessoa física. */
export function isTaxExempt(product: FixedIncomeProduct): boolean {
  return product === 'lci_lca' || product === 'savings';
}

export interface FixedIncomeQuote {
  product: FixedIncomeProduct;
  /** Taxa bruta ao ano. */
  grossAnnual: number;
  /** Rendimento bruto no prazo. */
  grossGain: Cents;
  iof: Cents;
  incomeTax: Cents;
  custody: Cents;
  /** Rendimento depois de IOF, IR e custódia. */
  netGain: Cents;
  /** Rendimento líquido equivalente ao ano. */
  netAnnual: number;
  /** null = pode usar neste prazo; senão, o motivo de não servir. */
  unavailable: string | null;
}

/** Rendimento de um valor aplicado por `days` dias corridos em um produto. */
export function quoteFixedIncome(
  product: FixedIncomeProduct,
  amount: Cents,
  days: number,
  rates: MarketRates,
  options = DEFAULT_FIXED_INCOME_OPTIONS,
): FixedIncomeQuote {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError('O valor deve ser um número inteiro de centavos');
  if (!Number.isFinite(days) || days < 1) throw new RangeError('O prazo deve ser de pelo menos 1 dia');

  const grossAnnual = grossAnnualRate(product, rates, options);
  const years = days / 365;
  const grossGain = Math.round(amount * ((1 + grossAnnual) ** years - 1));
  const exempt = isTaxExempt(product);
  const iof = exempt ? 0 : Math.round(grossGain * iofRate(days));
  const incomeTax = exempt ? 0 : Math.round((grossGain - iof) * incomeTaxRate(days));
  const custody =
    product === 'tesouro_selic'
      ? Math.round(Math.max(0, amount - TESOURO_SELIC_CUSTODY.exemptUpTo) * TESOURO_SELIC_CUSTODY.annualRate * years)
      : 0;
  const netGain = grossGain - iof - incomeTax - custody;
  const netAnnual = amount > 0 ? (1 + netGain / amount) ** (1 / years) - 1 : 0;

  const minDays = Math.round(LCI_LCA_MIN_MONTHS * 30.4375);
  const unavailable =
    product === 'lci_lca' && days < minDays ? `Carência mínima de ${LCI_LCA_MIN_MONTHS} meses.` : null;

  return { product, grossAnnual, grossGain, iof, incomeTax, custody, netGain, netAnnual, unavailable };
}

/** Compara os produtos no mesmo valor e prazo, do maior para o menor rendimento líquido. */
export function compareFixedIncome(
  products: readonly FixedIncomeProduct[],
  amount: Cents,
  days: number,
  rates: MarketRates,
  options = DEFAULT_FIXED_INCOME_OPTIONS,
): FixedIncomeQuote[] {
  return products
    .map((product) => quoteFixedIncome(product, amount, days, rates, options))
    .sort((a, b) => b.netAnnual - a.netAnnual);
}

/** O de maior rendimento líquido entre os que servem no prazo (null se nenhum serve). */
export function bestAvailable(quotes: readonly FixedIncomeQuote[]): FixedIncomeQuote | null {
  return quotes.filter((quote) => quote.unavailable === null).reduce<FixedIncomeQuote | null>(
    (best, quote) => (!best || quote.netAnnual > best.netAnnual ? quote : best),
    null,
  );
}

/** Taxa anual em mensal equivalente. */
export function annualToMonthly(annualRate: number): number {
  return (1 + annualRate) ** (1 / 12) - 1;
}

export interface SavingsProjection {
  months: number;
  /** Total aportado (saldo de hoje + aportes). */
  contributed: Cents;
  grossBalance: Cents;
  /** IR (e IOF) que seria descontado no resgate. */
  taxes: Cents;
  netBalance: Cents;
}

/**
 * Quanto um saldo rende até uma data com aportes mensais: o saldo de hoje e cada aporte
 * (no começo de cada mês) rendem até o fim do prazo, e o IR de cada um segue o tempo que
 * ele ficou aplicado. O saldo de hoje conta como aplicado agora.
 */
export function projectSavings(
  product: FixedIncomeProduct,
  input: { saved: Cents; monthly: Cents; months: number },
  rates: MarketRates,
  options = DEFAULT_FIXED_INCOME_OPTIONS,
): SavingsProjection {
  const { saved, monthly, months } = input;
  if (!Number.isInteger(months) || months < 1) throw new RangeError('O prazo deve ser de pelo menos 1 mês');
  if (!Number.isInteger(saved) || saved < 0 || !Number.isInteger(monthly) || monthly < 0) {
    throw new RangeError('Os valores devem ser números inteiros de centavos');
  }

  // Lotes: o saldo de hoje fica `months` meses; o aporte k (k = 1..months-1) fica months - k.
  const lots: Array<{ amount: Cents; months: number }> = [{ amount: saved, months }];
  for (let k = 1; k < months; k++) lots.push({ amount: monthly, months: months - k });

  let contributed = 0;
  let grossBalance = 0;
  let taxes = 0;
  for (const lot of lots) {
    if (lot.amount === 0) continue;
    const quote = quoteFixedIncome(product, lot.amount, Math.round(lot.months * 30.4375), rates, options);
    contributed += lot.amount;
    // Custódia é cobrada sobre o total; por lote ela ficaria isenta demais, então fica de fora aqui.
    grossBalance += lot.amount + quote.grossGain;
    taxes += quote.iof + quote.incomeTax;
  }

  return { months, contributed, grossBalance, taxes, netBalance: grossBalance - taxes };
}
