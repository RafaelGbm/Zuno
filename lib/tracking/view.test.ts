import { describe, expect, it } from 'vitest';
import { emptyBalances, type Ledger, type PlanBundle } from '../db/mappers';
import { EMPTY_RECONCILIATION } from '../db/reconciliation';
import type { GoalRow, PlanRow, PortfolioPositionRow } from '../db/schema';
import type { MarketData } from '../market/types';
import { buildBalanceForm, buildPerformanceView, buildSpendingItems, buildWealthView, WEALTH_MONTHS } from './view';

const NOW = new Date('2027-01-01T12:00:00Z');

const PLAN: PlanRow = {
  id: 'plano',
  userId: 'usuario',
  name: 'Meu plano',
  monthTurnDay: 25,
  goalMonthlyYield: 0.0085,
  emergencyTarget: 600_000,
  emergencyTargetAfterLoan: null,
  emergencyInitialBalance: 100_000,
  portfolioMode: 'rebalance',
  payday: 30,
  remindPayday: true,
  remindClose: true,
  onboardedAt: NOW,
  tourSeenAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};

const goal = (id: string, name: string, initialBalance: number): GoalRow => ({
  id,
  planId: PLAN.id,
  position: 0,
  kind: 'savings',
  name,
  target: 750_000,
  initialBalance,
  plannedEnd: null,
  productHint: 'CDB',
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
});

const position = (slot: PortfolioPositionRow['slot'], ticker: string, initialQuantity: number, unitPrice: number): PortfolioPositionRow => ({
  id: slot,
  planId: PLAN.id,
  slot,
  label: slot === 'cash' ? 'Caixa' : 'Ações',
  ticker,
  targetBp: 2_500,
  initialQuantity,
  unitPrice,
  minFraction: slot === 'cash' ? 0.01 : 1,
  unitLabel: slot === 'cash' ? 'título' : 'cota',
  priceUpdatedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
});

const BUNDLE: PlanBundle = {
  plan: PLAN,
  incomeSources: [],
  rules: [],
  goals: [goal('studio', 'Home studio', 50_000)],
  loan: null,
  positions: [position('cash', 'Tesouro Selic', 0, 1_700_000), position('equities', 'BOVA11', 10, 15_000)],
};

function ledger(overrides: Partial<Ledger> = {}): Ledger {
  return { committed: emptyBalances(), done: emptyBalances(), portfolioHistory: [], reconciliation: EMPTY_RECONCILIATION, ...overrides };
}

describe('buildWealthView', () => {
  it('soma o de antes do app, as transferências e o rendimento informado', () => {
    const view = buildWealthView({
      bundle: BUNDLE,
      ledger: ledger({
        reconciliation: {
          emergency: { offset: 2_000, reports: [{ at: '2027-02-10T12:00:00.000Z', value: 137_000, book: 135_000, offset: 2_000, sincePrevious: 2_000 }] },
          goals: {},
          portfolio: {},
        },
      }),
      transfers: [
        { month: '2027-01', group: 'emergency_fund', amount: 35_000 },
        { month: '2027-02', group: 'goals', amount: 350_000 },
      ],
      from: '2027-01',
      to: '2027-02',
    });
    // Antes do app: reserva R$ 1.000, meta R$ 500, carteira 10 × R$ 150.
    expect(view.points[0]).toMatchObject({ emergency_fund: 135_000, goals: 50_000, portfolio: 150_000, total: 335_000 });
    expect(view.points[1]).toMatchObject({ emergency_fund: 137_000, goals: 400_000, total: 687_000, gained: 2_000 });
    expect(view).toMatchObject({ total: 687_000, gained: 2_000, year: 2027, contributedThisYear: 385_000 });
    expect(view.lastReportAt).toBe('2027-02-10T12:00:00.000Z');
  });

  it(`mostra só os últimos ${WEALTH_MONTHS} meses`, () => {
    const view = buildWealthView({ bundle: BUNDLE, ledger: ledger(), transfers: [], from: '2025-01', to: '2027-02' });
    expect(view.points).toHaveLength(WEALTH_MONTHS);
    expect(view.points.at(-1)?.month).toBe('2027-02');
    expect(view.lastReportAt).toBeNull();
  });
});

describe('buildPerformanceView', () => {
  const rates = { cdi: { '2027-01': 0.01 }, ipca: { '2027-01': 0.004 } };

  it('valor de hoje = cotas × cotação do dia + dinheiro parado; o de antes do app entra no começo', () => {
    const done = emptyBalances();
    done.portfolioQuantity.equities = 1;
    const market: MarketData = {
      rates: null,
      quotes: { BOVA11: { ticker: 'BOVA11', price: 16_000, change30d: null, date: '2027-02-01', freshness: 'fresh' } },
      missingQuotes: [],
      brapi: 'configured',
    };
    const view = buildPerformanceView({
      bundle: BUNDLE,
      ledger: ledger({ done }),
      flows: [{ month: '2027-01', amount: 20_000, spent: 15_000 }],
      market,
      rates,
      since: '2027-01',
      current: '2027-02',
    });
    // Aportado: R$ 1.500 de antes + R$ 200. Hoje: 11 × R$ 160 + R$ 50 parados.
    expect(view).toMatchObject({ invested: 170_000, value: 181_000, gain: 11_000, pricedByMarket: true, since: '2027-01' });
    expect(view?.cdiValue).toBe(171_700);
  });

  it('sem nada na carteira, não há o que comparar', () => {
    const empty = { ...BUNDLE, positions: [position('cash', 'Tesouro Selic', 0, 1_700_000)] };
    expect(buildPerformanceView({ bundle: empty, ledger: ledger(), flows: [], market: null, rates, since: '2027-01', current: '2027-02' })).toBeNull();
  });
});

describe('buildSpendingItems', () => {
  it('compara só o que já foi informado', () => {
    const items = buildSpendingItems([
      { ruleId: 'lazer', label: 'Lazer', planned: 30_000, actual: 42_000 },
      { ruleId: 'mercado', label: 'Mercado', planned: 80_000, actual: null },
    ]);
    expect(items[0]?.check).toMatchObject({ status: 'over', over: 12_000 });
    expect(items[1]?.check).toBeNull();
  });
});

describe('buildBalanceForm', () => {
  it('traz os saldos de hoje para a pessoa corrigir', () => {
    const done = emptyBalances();
    done.emergency = 35_000;
    done.goals.studio = 350_000;
    done.portfolioQuantity.equities = 2;
    const form = buildBalanceForm(BUNDLE, ledger({ done }));
    expect(form.emergency).toEqual({ current: 135_000, lastReport: null });
    expect(form.goals).toEqual([{ id: 'studio', name: 'Home studio', current: 400_000, lastReport: null }]);
    expect(form.portfolio.map((part) => [part.slot, part.current])).toEqual([
      ['cash', 0],
      ['equities', 12],
    ]);
  });
});
