import type { Cents } from '../engine/types';
import type { MarketRates } from '../engine/fixed-income';

/** Cotação de um ativo da carteira (ETF, FII...). */
export interface MarketQuote {
  ticker: string;
  /** Último fechamento, em centavos. */
  price: Cents;
  /** Variação em 30 dias pelo fechamento ajustado (-0,12 = queda de 12%); null sem histórico. */
  change30d: number | null;
  /** Data do pregão da cotação (YYYY-MM-DD). */
  date: string;
}

/**
 * - `fresh`: buscado hoje;
 * - `stale`: a fonte falhou hoje e o dado é o último guardado.
 */
export type Freshness = 'fresh' | 'stale';

export interface MarketData {
  /** Selic, CDI e IPCA (null se nunca deu para buscar). */
  rates: { values: MarketRates; date: string; freshness: Freshness } | null;
  /** Cotações por ticker. */
  quotes: Record<string, MarketQuote & { freshness: Freshness }>;
  /** Tickers da carteira sem cotação (sem token ou falha sem nada guardado). */
  missingQuotes: string[];
  /** Sem `BRAPI_TOKEN`, as cotações não são buscadas. */
  brapi: 'configured' | 'no_token';
}

export type MarketSource = 'bcb' | 'brapi';

export class MarketFetchError extends Error {
  constructor(
    message: string,
    readonly source: MarketSource,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'MarketFetchError';
  }
}

/** `fetch` injetável (os testes passam um falso). */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
