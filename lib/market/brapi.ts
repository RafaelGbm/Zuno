import { z } from 'zod';
import { todayIso } from '../dates';
import { fetchJson } from './http';
import { type FetchLike, MarketFetchError, type MarketQuote } from './types';

/*
 * brapi.dev: histórico diário de 1 mês (GET /api/v2/stocks/historical). Uma chamada por
 * ativo dá o último fechamento e a variação em 30 dias. Exige token (header Bearer) para
 * ETFs e FIIs; o plano grátis aceita 1 ativo por chamada e 1 chamada de cada vez.
 */

const BRAPI_HISTORY_URL = 'https://brapi.dev/api/v2/stocks/historical';

/** Ticker negociado na B3 (BOVA11, XFIX11, IVVB11, PETR4...). "Tesouro Selic" não é. */
export function isB3Ticker(ticker: string): boolean {
  return /^[A-Z]{4}\d{1,2}[A-Z]?$/.test(ticker.trim().toUpperCase());
}

export function brapiHistoryUrl(ticker: string): string {
  return `${BRAPI_HISTORY_URL}?symbols=${encodeURIComponent(ticker)}&range=1mo&interval=1d`;
}

const pointSchema = z.object({
  /** Unix timestamp em segundos. */
  date: z.number().int(),
  close: z.number().nullable(),
  adjustedClose: z.number().nullable(),
});

const historySchema = z.object({
  results: z
    .array(
      z.object({
        requestedSymbol: z.string(),
        symbol: z.string(),
        data: z.object({ historicalDataPrice: z.array(pointSchema) }),
      }),
    )
    .min(1),
});

/** Janela da variação: o primeiro pregão dentro de 31 dias antes do último. */
const CHANGE_WINDOW_SECONDS = 31 * 24 * 60 * 60;

/**
 * Último fechamento (preço) e variação em 30 dias pelo fechamento ajustado, que desconta
 * proventos (o rendimento mensal de um FII não conta como queda).
 */
export function parseHistory(json: unknown, ticker: string): MarketQuote {
  const parsed = historySchema.safeParse(json);
  if (!parsed.success) throw new MarketFetchError(`Resposta da brapi em formato inesperado para ${ticker}`, 'brapi');

  const result = parsed.data.results.find((item) => item.requestedSymbol.toUpperCase() === ticker.toUpperCase()) ?? parsed.data.results[0]!;
  const points = result.data.historicalDataPrice.filter((point) => point.close !== null).sort((a, b) => a.date - b.date);
  const last = points.at(-1);
  if (!last || last.close === null || last.close <= 0) {
    throw new MarketFetchError(`Sem cotação recente para ${ticker}`, 'brapi');
  }

  const adjusted = (point: (typeof points)[number]) => point.adjustedClose ?? point.close;
  const base = points.find((point) => point.date >= last.date - CHANGE_WINDOW_SECONDS);
  const baseValue = base ? adjusted(base) : null;
  const lastValue = adjusted(last);
  const change30d =
    base && base !== last && baseValue && lastValue ? Number((lastValue / baseValue - 1).toFixed(6)) : null;

  return {
    ticker: ticker.toUpperCase(),
    price: Math.round(last.close * 100),
    change30d,
    date: todayIso(new Date(last.date * 1000)),
  };
}

export async function fetchBrapiQuote(ticker: string, token: string, fetchImpl: FetchLike = fetch): Promise<MarketQuote> {
  const json = await fetchJson('brapi', brapiHistoryUrl(ticker), fetchImpl, { Authorization: `Bearer ${token}` });
  return parseHistory(json, ticker);
}
