/**
 * Teste de integração do cache de mercado contra o Postgres do Supabase local.
 * Roda com `npm run test:db` (lê .env.local). No `npm test` comum, é pulado.
 * Usa datas em 2099 e tickers de teste, e apaga as linhas no final, para não misturar
 * com o cache de verdade.
 */
import { gte } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '../db/client';
import { marketSnapshots } from '../db/schema';
import { loadMarketData } from './snapshot';
import type { FetchLike } from './types';

const enabled = Boolean(process.env.DATABASE_URL);

const TODAY = '2099-01-12';
const TOMORROW = '2099-01-13';

function sgs(values: Array<[string, string]>) {
  return values.map(([data, valor]) => ({ data, valor }));
}

function history(ticker: string, closes: number[]) {
  const last = Date.UTC(2099, 0, 9, 13) / 1000;
  const points = closes.map((close, index) => ({
    date: last - (closes.length - 1 - index) * 7 * 86_400,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
    adjustedClose: close,
  }));
  return { results: [{ requestedSymbol: ticker, symbol: ticker, changed: false, data: { usedInterval: '1d', usedRange: '1mo', historicalDataPrice: points } }] };
}

/** `fetch` falso que conta as chamadas; `down` simula as duas APIs fora do ar. */
function fakeFetch(state: { down: boolean }) {
  const calls: string[] = [];
  const impl: FetchLike = async (url) => {
    calls.push(url);
    if (state.down) return new Response('', { status: 503 });
    const series = /bcdata\.sgs\.(\d+)/.exec(url)?.[1];
    const body =
      series === '432'
        ? sgs([['09/01/2099', '10.00'], ['20/01/2099', '9.50']])
        : series === '12'
          ? sgs([['09/01/2099', '0.037']])
          : series === '433'
            ? sgs(Array.from({ length: 12 }, (_, i) => [`01/${String(i + 1).padStart(2, '0')}/2098`, '0.40'] as [string, string]))
            : history('ZTST11', [100, 98, 95, 90, 86]);
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { impl, calls };
}

describe.skipIf(!enabled)('cache de mercado (banco local)', () => {
  afterAll(async () => {
    await getDb().delete(marketSnapshots).where(gte(marketSnapshots.referenceDate, '2099-01-01'));
    await closeDb();
  });

  const state = { down: false };
  const { impl, calls } = fakeFetch(state);
  let clock = Date.UTC(2099, 0, 12, 15);
  const options = { tickers: ['Tesouro Selic', 'ZTST11'], brapiToken: 'teste', fetchImpl: impl, now: () => clock };

  it('primeira leitura do dia busca e grava', async () => {
    const data = await loadMarketData(getDb(), { ...options, today: TODAY });

    expect(calls).toHaveLength(4);
    expect(data.rates).toMatchObject({ date: '2099-01-09', freshness: 'fresh', values: { selicAnnual: 0.1 } });
    expect(data.quotes.ZTST11).toMatchObject({ price: 8_600, change30d: -0.14, freshness: 'fresh' });
    expect(data.missingQuotes).toEqual([]);

    const saved = await getDb().select().from(marketSnapshots).where(gte(marketSnapshots.referenceDate, '2099-01-01'));
    expect(saved.map((row) => row.key).sort()).toEqual(['ZTST11', 'cdi', 'ipca_12m', 'selic']);
  });

  it('no mesmo dia, lê do banco sem chamar as APIs', async () => {
    calls.length = 0;
    const data = await loadMarketData(getDb(), { ...options, today: TODAY });

    expect(calls).toHaveLength(0);
    expect(data.quotes.ZTST11?.price).toBe(8_600);
  });

  it('no dia seguinte, com as APIs fora do ar, usa o último dado e espera antes de tentar de novo', async () => {
    state.down = true;
    calls.length = 0;
    const data = await loadMarketData(getDb(), { ...options, today: TOMORROW });

    expect(calls.length).toBeGreaterThan(0);
    expect(data.rates?.freshness).toBe('stale');
    expect(data.quotes.ZTST11).toMatchObject({ price: 8_600, freshness: 'stale' });

    calls.length = 0;
    clock += 60_000;
    await loadMarketData(getDb(), { ...options, today: TOMORROW });
    expect(calls).toHaveLength(0);
  });

  it('sem token, não busca cotação e avisa o que falta', async () => {
    const data = await loadMarketData(getDb(), { ...options, tickers: ['ZTSU11'], brapiToken: null, today: TOMORROW });
    expect(data).toMatchObject({ brapi: 'no_token', missingQuotes: ['ZTSU11'] });
  });
});
