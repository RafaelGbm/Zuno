import { describe, expect, it } from 'vitest';
import history from './fixtures/brapi-bova11.json';
import { brapiHistoryUrl, fetchBrapiQuote, isB3Ticker, parseHistory } from './brapi';
import { MarketFetchError } from './types';

describe('isB3Ticker', () => {
  it('reconhece tickers da B3 e ignora Tesouro', () => {
    expect(['BOVA11', 'XFIX11', 'IVVB11', 'PETR4', 'bova11'].every(isB3Ticker)).toBe(true);
    expect(['Tesouro Selic', 'BOVA', 'CDB', ''].some(isB3Ticker)).toBe(false);
  });
});

describe('parseHistory', () => {
  it('pega o último fechamento e a variação em 30 dias pelo ajustado', () => {
    expect(parseHistory(history, 'BOVA11')).toEqual({ ticker: 'BOVA11', price: 12_900, change30d: -0.14, date: '2026-12-18' });
  });

  it('sem pregão anterior na janela, a variação fica nula', () => {
    const single = structuredClone(history);
    single.results[0]!.data.historicalDataPrice = single.results[0]!.data.historicalDataPrice.slice(-1);
    expect(parseHistory(single, 'BOVA11').change30d).toBeNull();
  });

  it('recusa resposta sem cotação ou fora do formato', () => {
    const empty = structuredClone(history);
    empty.results[0]!.data.historicalDataPrice = [];
    expect(() => parseHistory(empty, 'BOVA11')).toThrow(MarketFetchError);
    expect(() => parseHistory({ error: true, message: 'x' }, 'BOVA11')).toThrow(MarketFetchError);
  });
});

describe('fetchBrapiQuote', () => {
  it('manda o token no header, não na URL', async () => {
    let seen: { url: string; auth: string | null } | null = null;
    const impl = async (url: string, init?: RequestInit) => {
      seen = { url, auth: new Headers(init?.headers).get('Authorization') };
      return new Response(JSON.stringify(history), { status: 200 });
    };

    const quote = await fetchBrapiQuote('BOVA11', 'segredo', impl);
    expect(quote.price).toBe(12_900);
    expect(seen).toEqual({ url: brapiHistoryUrl('BOVA11'), auth: 'Bearer segredo' });
    expect(brapiHistoryUrl('BOVA11')).not.toContain('token');
  });

  it('token inválido vira MarketFetchError com o status', async () => {
    const impl = async () => new Response(JSON.stringify({ error: true, message: 'MISSING_TOKEN' }), { status: 401 });
    await expect(fetchBrapiQuote('BOVA11', 'x', impl)).rejects.toMatchObject({ source: 'brapi', status: 401 });
  });
});
