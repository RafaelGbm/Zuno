import { goalBalances, type Ledger, type PlanBundle, toPortfolioPositions } from '../db/mappers';
import type { TargetReconciliation } from '../db/reconciliation';
import { type SpendingRow, wealthAdjustments } from '../db/tracking';
import { parseYearMonth } from '../engine/calendar';
import { type MonthlyRates, type PortfolioPerformance, portfolioPerformance } from '../engine/performance';
import { checkSpending, type SpendingCheck } from '../engine/spending';
import type { Cents, PortfolioSlot, YearMonth } from '../engine/types';
import { contributedInYear, type WealthPoint, wealthSeries, type WealthTransfer } from '../engine/wealth';
import { quoteFor, withMarketPrices } from '../market/apply';
import type { MarketData } from '../market/types';

/*
 * O que as telas de acompanhamento mostram, montado a partir dos dados. Puro e testável;
 * a busca no banco fica em `load.ts`.
 */

/** Quantos meses o gráfico do patrimônio mostra. */
export const WEALTH_MONTHS = 12;

export interface WealthView {
  points: WealthPoint[];
  /** Patrimônio de hoje (último ponto). */
  total: Cents;
  /** Rendimento reconhecido pelos saldos informados (reserva e metas). */
  gained: Cents;
  year: number;
  contributedThisYear: Cents;
  /** Último saldo informado (null = nunca informou). */
  lastReportAt: string | null;
}

function latestReportAt(reconciliation: Ledger['reconciliation']): string | null {
  const targets: TargetReconciliation[] = [
    ...(reconciliation.emergency ? [reconciliation.emergency] : []),
    ...Object.values(reconciliation.goals),
    ...Object.values(reconciliation.portfolio),
  ];
  const dates = targets.flatMap((target) => target.reports.map((report) => report.at)).sort();
  return dates.at(-1) ?? null;
}

/** Valor de antes do app da carteira (cotas iniciais × preço cadastrado). */
function initialPortfolioValue(bundle: PlanBundle): Cents {
  return bundle.positions.reduce((sum, row) => sum + Math.round(row.initialQuantity * row.unitPrice), 0);
}

export function buildWealthView(input: {
  bundle: PlanBundle;
  ledger: Ledger;
  transfers: readonly WealthTransfer[];
  /** Primeiro mês do app (configuração do plano ou primeira entrada). */
  from: YearMonth;
  /** Mês de referência de hoje. */
  to: YearMonth;
}): WealthView {
  const { bundle, ledger } = input;
  const all = wealthSeries({
    initial: {
      emergency_fund: bundle.plan.emergencyInitialBalance,
      goals: bundle.goals.reduce((sum, goal) => sum + goal.initialBalance, 0),
      portfolio: initialPortfolioValue(bundle),
    },
    from: input.from,
    to: input.to,
    transfers: input.transfers,
    adjustments: wealthAdjustments(ledger.reconciliation),
  });
  const last = all.at(-1);
  const year = parseYearMonth(input.to).year;
  return {
    points: all.slice(-WEALTH_MONTHS),
    total: last?.total ?? 0,
    gained: last?.gained ?? 0,
    year,
    contributedThisYear: contributedInYear(input.transfers, year),
    lastReportAt: latestReportAt(ledger.reconciliation),
  };
}

export interface PerformanceView extends PortfolioPerformance {
  /** Desde quando a comparação conta. */
  since: YearMonth;
  /** Se o valor de hoje usa cotação do dia (senão, os preços cadastrados no plano). */
  pricedByMarket: boolean;
}

/**
 * Rentabilidade da carteira: o valor de antes do app entra no primeiro mês, depois cada
 * aporte feito. Valor de hoje = cotas (com o saldo informado) × preço + dinheiro parado.
 */
export function buildPerformanceView(input: {
  bundle: PlanBundle;
  ledger: Ledger;
  flows: ReadonlyArray<{ month: YearMonth; amount: Cents; spent: Cents }>;
  market: MarketData | null;
  rates: { cdi: MonthlyRates; ipca: MonthlyRates };
  since: YearMonth;
  current: YearMonth;
}): PerformanceView | null {
  const initial = initialPortfolioValue(input.bundle);
  const flows = [
    ...(initial > 0 ? [{ month: input.since, amount: initial }] : []),
    ...input.flows.map((flow) => ({ month: flow.month, amount: flow.amount })),
  ];
  if (flows.length === 0) return null;

  const positions = withMarketPrices(toPortfolioPositions(input.bundle, input.ledger.done), input.market);
  const invested = positions.reduce((sum, position) => sum + Math.round(position.quantity * position.unitPrice), 0);
  const cash = Math.max(0, input.flows.reduce((sum, flow) => sum + flow.amount - flow.spent, 0));
  const pricedByMarket = input.bundle.positions.some((row) => quoteFor(row, input.market) !== undefined);

  return {
    ...portfolioPerformance({ flows, value: invested + cash, cdi: input.rates.cdi, ipca: input.rates.ipca, until: input.current }),
    since: input.since,
    pricedByMarket,
  };
}

export interface SpendingItem extends SpendingRow {
  /** null = ainda não informou o gasto do mês. */
  check: SpendingCheck | null;
}

export function buildSpendingItems(rows: readonly SpendingRow[]): SpendingItem[] {
  return rows.map((row) => ({
    ...row,
    check: row.actual === null ? null : checkSpending({ ruleId: row.ruleId, label: row.label, planned: row.planned, actual: row.actual }),
  }));
}

/** Último saldo informado de um destino, para a folha de saldos. */
export interface LastReport {
  at: string;
  /** Quanto rendeu desde o anterior (centavos; na carteira, em cotas). */
  sincePrevious: number;
}

export interface BalanceFormView {
  emergency: { current: Cents; lastReport: LastReport | null };
  goals: Array<{ id: string; name: string; current: Cents; lastReport: LastReport | null }>;
  portfolio: Array<{
    slot: PortfolioSlot;
    label: string;
    ticker: string;
    unitLabel: string;
    minFraction: number;
    current: number;
    lastReport: LastReport | null;
  }>;
}

function lastReportOf(target: TargetReconciliation | null | undefined): LastReport | null {
  const report = target?.reports.at(-1);
  return report ? { at: report.at, sincePrevious: report.sincePrevious } : null;
}

/**
 * Saldos de hoje (já com o que foi informado antes), para a pessoa corrigir. O financiamento
 * já em andamento fica de fora: o saldo devedor se ajusta na tela Plano.
 */
export function buildBalanceForm(bundle: PlanBundle, ledger: Ledger): BalanceFormView {
  const done = goalBalances(bundle, ledger.done);
  const activeLoanGoal = bundle.loan && bundle.loan.status !== 'planned' ? bundle.loan.goalId : null;
  return {
    emergency: {
      current: Math.max(0, bundle.plan.emergencyInitialBalance + ledger.done.emergency),
      lastReport: lastReportOf(ledger.reconciliation.emergency),
    },
    goals: bundle.goals
      .filter((goal) => goal.id !== activeLoanGoal)
      .map((goal) => ({
        id: goal.id,
        name: goal.name,
        current: Math.max(0, done[goal.id] ?? 0),
        lastReport: lastReportOf(ledger.reconciliation.goals[goal.id]),
      })),
    portfolio: toPortfolioPositions(bundle, ledger.done).map((position) => ({
      slot: position.slot,
      label: position.label,
      ticker: position.ticker,
      unitLabel: position.unitLabel,
      minFraction: position.minFraction,
      current: Math.max(0, position.quantity),
      lastReport: lastReportOf(ledger.reconciliation.portfolio[position.slot]),
    })),
  };
}
