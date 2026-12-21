import { describe, expect, it } from 'vitest';
import { latestByKey, marketDataFromRows, marketTickers, quoteToRow, ratesToRows, type SnapshotLike, staleParts } from './cache';

const TODAY = '2026-12-21';
const todayAt = new Date('2026-12-21T12:00:00-03:00');
const yesterdayAt = new Date('2026-12-20T12:00:00-03:00');

function row(overrides: Partial<SnapshotLike> & Pick<SnapshotLike, 'kind' | 'key' | 'value'>): SnapshotLike {
  return { change30d: null, referenceDate: '2026-12-18', fetchedAt: todayAt, ...overrides };
}

const RATES = [
  row({ kind: 'rate', key: 'selic', value: 0.1375 }),
  row({ kind: 'rate', key: 'cdi', value: 0.1365 }),
  row({ kind: 'rate', key: 'ipca_12m', value: 0.0451 }),
];

describe('marketTickers', () => {
  it('só tickers da B3, em maiúsculas e sem repetir', () => {
    expect(marketTickers(['Tesouro Selic', 'bova11', 'BOVA11', 'XFIX11'])).toEqual(['BOVA11', 'XFIX11']);
  });
});

describe('latestByKey', () => {
  it('fica com a data de referência mais nova e, no empate, a última busca', () => {
    const latest = latestByKey([
      row({ kind: 'quote', key: 'BOVA11', value: 13_000, referenceDate: '2026-12-17' }),
      row({ kind: 'quote', key: 'BOVA11', value: 12_900, referenceDate: '2026-12-18', fetchedAt: yesterdayAt }),
      row({ kind: 'quote', key: 'BOVA11', value: 12_950, referenceDate: '2026-12-18', fetchedAt: todayAt }),
    ]);
    expect(latest.get('quote:BOVA11')?.value).toBe(12_950);
  });
});

describe('marketDataFromRows', () => {
  it('monta taxas e cotações e marca o que foi buscado hoje', () => {
    const data = marketDataFromRows(
      [...RATES, row({ kind: 'quote', key: 'BOVA11', value: 12_900, change30d: -0.14, fetchedAt: yesterdayAt })],
      { tickers: ['Tesouro Selic', 'BOVA11', 'XFIX11'], today: TODAY, brapi: 'configured' },
    );

    expect(data.rates).toEqual({
      values: { selicAnnual: 0.1375, cdiAnnual: 0.1365, ipca12m: 0.0451 },
      date: '2026-12-18',
      freshness: 'fresh',
    });
    expect(data.quotes.BOVA11).toMatchObject({ price: 12_900, change30d: -0.14, freshness: 'stale' });
    expect(data.missingQuotes).toEqual(['XFIX11']);
    expect(staleParts(data, ['BOVA11', 'XFIX11'])).toEqual({ rates: false, tickers: ['BOVA11', 'XFIX11'] });
  });

  it('sem Selic ou CDI, não há taxas', () => {
    const data = marketDataFromRows([RATES[0]!], { tickers: [], today: TODAY, brapi: 'no_token' });
    expect(data.rates).toBeNull();
    expect(staleParts(data, []).rates).toBe(true);
  });
});

describe('linhas para gravar', () => {
  it('taxas viram 3 linhas (sem IPCA, 2) e cotação vira 1', () => {
    const fetched = { values: { selicAnnual: 0.1375, cdiAnnual: 0.1365, ipca12m: null }, date: '2026-12-18' };
    expect(ratesToRows(fetched).map((item) => [item.key, item.value])).toEqual([
      ['selic', 0.1375],
      ['cdi', 0.1365],
    ]);
    expect(quoteToRow({ ticker: 'BOVA11', price: 12_900, change30d: -0.14, date: '2026-12-18' })).toMatchObject({
      planId: null,
      kind: 'quote',
      key: 'BOVA11',
      value: 12_900,
      source: 'brapi',
    });
  });
});
