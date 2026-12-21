import { todayIso } from '../dates';
import type { MarketRates } from '../engine/fixed-income';
import type { MarketSnapshotRow } from '../db/schema';
import { isB3Ticker } from './brapi';
import type { Freshness, MarketData, MarketQuote } from './types';

/*
 * Cache diário em `market_snapshots` (plan_id nulo = dado público). Puro: monta o
 * `MarketData` a partir das linhas e diz o que precisa ser buscado de novo.
 * - taxas: kind "rate", chaves selic, cdi e ipca_12m, valor como fração ao ano;
 * - cotações: kind "quote", chave = ticker, valor em centavos, change30d como fração.
 * `reference_date` é a data do dado; `fetched_at` diz se foi buscado hoje.
 */

export const RATE_KEYS = { selic: 'selic', cdi: 'cdi', ipca12m: 'ipca_12m' } as const;

export type SnapshotLike = Pick<MarketSnapshotRow, 'kind' | 'key' | 'value' | 'change30d' | 'referenceDate' | 'fetchedAt'>;

/** Tickers da carteira que têm cotação na B3, sem repetir. */
export function marketTickers(tickers: readonly string[]): string[] {
  return [...new Set(tickers.map((ticker) => ticker.trim().toUpperCase()).filter(isB3Ticker))];
}

function freshness(row: SnapshotLike, today: string): Freshness {
  return todayIso(row.fetchedAt) === today ? 'fresh' : 'stale';
}

/** A linha mais recente de cada (kind, key): maior data do dado e, no empate, a última busca. */
export function latestByKey(rows: readonly SnapshotLike[]): Map<string, SnapshotLike> {
  const latest = new Map<string, SnapshotLike>();
  for (const row of rows) {
    const key = `${row.kind}:${row.key}`;
    const current = latest.get(key);
    const newer =
      !current ||
      row.referenceDate > current.referenceDate ||
      (row.referenceDate === current.referenceDate && row.fetchedAt > current.fetchedAt);
    if (newer) latest.set(key, row);
  }
  return latest;
}

export function marketDataFromRows(
  rows: readonly SnapshotLike[],
  options: { tickers: readonly string[]; today: string; brapi: MarketData['brapi'] },
): MarketData {
  const latest = latestByKey(rows);
  const rate = (key: string) => latest.get(`rate:${key}`);

  const selic = rate(RATE_KEYS.selic);
  const cdi = rate(RATE_KEYS.cdi);
  const ipca = rate(RATE_KEYS.ipca12m);
  let rates: MarketData['rates'] = null;
  if (selic && cdi) {
    const values: MarketRates = { selicAnnual: selic.value, cdiAnnual: cdi.value, ipca12m: ipca?.value ?? null };
    const fresh = freshness(selic, options.today) === 'fresh' && freshness(cdi, options.today) === 'fresh';
    rates = { values, date: cdi.referenceDate, freshness: fresh ? 'fresh' : 'stale' };
  }

  const quotes: MarketData['quotes'] = {};
  const missingQuotes: string[] = [];
  for (const ticker of marketTickers(options.tickers)) {
    const row = latest.get(`quote:${ticker}`);
    if (!row) {
      missingQuotes.push(ticker);
      continue;
    }
    quotes[ticker] = {
      ticker,
      price: Math.round(row.value),
      change30d: row.change30d,
      date: row.referenceDate,
      freshness: freshness(row, options.today),
    };
  }

  return { rates, quotes, missingQuotes, brapi: options.brapi };
}

/** O que precisa ser buscado de novo hoje. */
export function staleParts(data: MarketData, tickers: readonly string[]): { rates: boolean; tickers: string[] } {
  return {
    rates: data.rates?.freshness !== 'fresh',
    tickers: marketTickers(tickers).filter((ticker) => data.quotes[ticker]?.freshness !== 'fresh'),
  };
}

type SnapshotInsert = Omit<SnapshotLike, 'fetchedAt'> & { planId: null; source: string };

export function ratesToRows(fetched: { values: MarketRates; date: string }): SnapshotInsert[] {
  const row = (key: string, value: number): SnapshotInsert => ({
    planId: null,
    kind: 'rate',
    key,
    value,
    change30d: null,
    referenceDate: fetched.date,
    source: 'bcb',
  });
  const rows = [row(RATE_KEYS.selic, fetched.values.selicAnnual), row(RATE_KEYS.cdi, fetched.values.cdiAnnual)];
  if (fetched.values.ipca12m !== null) rows.push(row(RATE_KEYS.ipca12m, fetched.values.ipca12m));
  return rows;
}

export function quoteToRow(quote: MarketQuote): SnapshotInsert {
  return {
    planId: null,
    kind: 'quote',
    key: quote.ticker,
    value: quote.price,
    change30d: quote.change30d,
    referenceDate: quote.date,
    source: 'brapi',
  };
}
