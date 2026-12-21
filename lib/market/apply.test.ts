import { describe, expect, it } from 'vitest';
import { buildPositions } from '../engine/test-fixtures';
import { portfolioChanges, withMarketPrices } from './apply';
import type { MarketData } from './types';

const MARKET: MarketData = {
  rates: null,
  quotes: {
    BOVA11: { ticker: 'BOVA11', price: 12_900, change30d: -0.14, date: '2026-12-18', freshness: 'fresh' },
    XFIX11: { ticker: 'XFIX11', price: 1_050, change30d: null, date: '2026-12-18', freshness: 'stale' },
  },
  missingQuotes: ['IVVB11'],
  brapi: 'configured',
};

describe('withMarketPrices', () => {
  it('usa a cotação quando há e mantém o preço do plano no resto', () => {
    const prices = withMarketPrices(buildPositions(), MARKET).map((position) => [position.ticker, position.unitPrice]);
    expect(prices).toEqual([
      ['Tesouro Selic', 1_900_000],
      ['XFIX11', 1_050],
      ['BOVA11', 12_900],
      ['IVVB11', 42_000],
    ]);
  });

  it('sem dados de mercado, nada muda', () => {
    expect(withMarketPrices(buildPositions(), null)).toEqual(buildPositions());
  });
});

describe('portfolioChanges', () => {
  it('só as partes com variação conhecida', () => {
    expect(portfolioChanges(buildPositions(), MARKET)).toEqual([{ slot: 'equities', change30d: -0.14, ticker: 'BOVA11' }]);
  });
});
