import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { DbOrTx } from '../db/client';
import { marketSnapshots, portfolioPositions } from '../db/schema';
import { fetchBcbRates, isoMinusDays } from './bcb';
import { fetchBrapiQuote } from './brapi';
import {
  marketDataFromRows,
  marketTickers,
  quoteToRow,
  RATE_KEYS,
  ratesToRows,
  type SnapshotLike,
  staleParts,
} from './cache';
import type { FetchLike, MarketData } from './types';

/*
 * Dados de mercado com cache diário: a primeira leitura do dia busca no BCB e na brapi e
 * grava em `market_snapshots`; as seguintes leem do banco. Se uma fonte falha, vale o
 * último dado guardado (marcado como `stale`) e a fonte só é tentada de novo depois de
 * uma pausa, para uma API fora do ar não atrasar toda tela.
 */

/** Pausa depois de uma falha antes de tentar a mesma fonte de novo. */
const RETRY_AFTER_MS = 10 * 60 * 1000;

/** Até quantos dias para trás o último dado guardado ainda serve. */
const MAX_AGE_DAYS = 60;

/** Falhas recentes por fonte ("bcb" ou ticker), por processo. */
const failures = new Map<string, number>();

function canTry(source: string, now: number): boolean {
  const failedAt = failures.get(source);
  return failedAt === undefined || now - failedAt >= RETRY_AFTER_MS;
}

export interface LoadMarketOptions {
  today: string;
  /** Tickers da carteira (os que não são da B3, como "Tesouro Selic", são ignorados). */
  tickers: readonly string[];
  /** Token da brapi; padrão: `BRAPI_TOKEN` do ambiente. */
  brapiToken?: string | null;
  fetchImpl?: FetchLike;
  now?: () => number;
  /**
   * Tempo máximo de espera pela busca. Passou disso, devolve o cache (ou nada) e a busca
   * continua em segundo plano, gravando para a próxima leitura. Sem valor, espera a busca.
   */
  waitMs?: number;
}

/** Buscas em andamento, para não buscar duas vezes ao mesmo tempo. */
const inflight = new Map<string, Promise<MarketData>>();

async function readRows(db: DbOrTx, today: string, tickers: readonly string[]): Promise<SnapshotLike[]> {
  const rateKeys = Object.values(RATE_KEYS);
  const keyFilter =
    tickers.length > 0
      ? or(
          and(eq(marketSnapshots.kind, 'rate'), inArray(marketSnapshots.key, rateKeys)),
          and(eq(marketSnapshots.kind, 'quote'), inArray(marketSnapshots.key, [...tickers])),
        )
      : and(eq(marketSnapshots.kind, 'rate'), inArray(marketSnapshots.key, rateKeys));

  return db
    .select({
      kind: marketSnapshots.kind,
      key: marketSnapshots.key,
      value: marketSnapshots.value,
      change30d: marketSnapshots.change30d,
      referenceDate: marketSnapshots.referenceDate,
      fetchedAt: marketSnapshots.fetchedAt,
    })
    .from(marketSnapshots)
    .where(
      and(
        isNull(marketSnapshots.planId),
        gte(marketSnapshots.referenceDate, isoMinusDays(today, MAX_AGE_DAYS)),
        keyFilter,
      ),
    )
    .orderBy(desc(marketSnapshots.referenceDate), desc(marketSnapshots.fetchedAt));
}

export async function loadMarketData(db: DbOrTx, options: LoadMarketOptions): Promise<MarketData> {
  const { today } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const token = options.brapiToken === undefined ? process.env.BRAPI_TOKEN?.trim() || null : options.brapiToken;
  const tickers = marketTickers(options.tickers);
  const brapi: MarketData['brapi'] = token ? 'configured' : 'no_token';

  const rows = await readRows(db, today, tickers);
  const cached = marketDataFromRows(rows, { tickers, today, brapi });
  const stale = staleParts(cached, tickers);
  if (!stale.rates && (stale.tickers.length === 0 || !token)) return cached;

  // Uma busca por vez para o mesmo dia e carteira (painel e Recebi podem pedir juntos).
  const flightKey = `${today}|${tickers.join(',')}|${brapi}`;
  let refreshing = inflight.get(flightKey);
  if (!refreshing) {
    refreshing = refresh(db, { today, tickers, token, brapi, fetchImpl, now, rows, cached, stale })
      .catch((error: unknown) => {
        console.warn('[market] Falha ao atualizar o cache de mercado:', error);
        return cached;
      })
      .finally(() => inflight.delete(flightKey));
    inflight.set(flightKey, refreshing);
  }

  if (options.waitMs === undefined) return refreshing;
  // Passou do tempo: a tela segue com o cache e a busca termina em segundo plano.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<MarketData>((resolve) => {
    timer = setTimeout(() => resolve(cached), options.waitMs);
  });
  try {
    return await Promise.race([refreshing, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

interface RefreshInput {
  today: string;
  tickers: string[];
  token: string | null;
  brapi: MarketData['brapi'];
  fetchImpl: FetchLike;
  now: () => number;
  rows: SnapshotLike[];
  cached: MarketData;
  stale: ReturnType<typeof staleParts>;
}

/** Busca o que está velho, grava no cache e devolve os dados atualizados. */
async function refresh(db: DbOrTx, input: RefreshInput): Promise<MarketData> {
  const { today, tickers, token, brapi, fetchImpl, now, rows, cached, stale } = input;
  const inserts: Array<ReturnType<typeof ratesToRows>[number]> = [];

  if (stale.rates && canTry('bcb', now())) {
    try {
      inserts.push(...ratesToRows(await fetchBcbRates(today, fetchImpl)));
    } catch (error) {
      failures.set('bcb', now());
      console.warn('[market] BCB indisponível, usando o último dado guardado:', error);
    }
  }

  if (token) {
    // Um ativo por vez: o plano grátis da brapi aceita uma chamada simultânea.
    for (const ticker of stale.tickers) {
      if (!canTry(ticker, now())) continue;
      try {
        inserts.push(quoteToRow(await fetchBrapiQuote(ticker, token, fetchImpl)));
      } catch (error) {
        failures.set(ticker, now());
        console.warn(`[market] Cotação de ${ticker} indisponível, usando a última guardada:`, error);
      }
    }
  }

  if (inserts.length === 0) return cached;

  // A hora da busca vem do mesmo relógio que decide se o dado é de hoje.
  const fetchedAt = new Date(now());
  try {
    await db
      .insert(marketSnapshots)
      .values(inserts.map((row) => ({ ...row, fetchedAt })))
      .onConflictDoUpdate({
        target: [marketSnapshots.planId, marketSnapshots.kind, marketSnapshots.key, marketSnapshots.referenceDate],
        set: {
          value: sql`excluded.value`,
          change30d: sql`excluded.change30d`,
          source: sql`excluded.source`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
  } catch (error) {
    // Sem gravar, o dado buscado ainda serve para esta resposta.
    console.warn('[market] Não consegui gravar o cache de mercado:', error);
  }

  return marketDataFromRows([...rows, ...inserts.map((row) => ({ ...row, fetchedAt }))], { tickers, today, brapi });
}

/**
 * Dados de mercado para a carteira de um plano. Nunca lança: sem banco ou sem rede,
 * devolve null e as telas seguem com os preços do plano e dicas sem números.
 */
export async function loadPlanMarketData(
  db: DbOrTx,
  planId: string,
  today: string,
  options: Pick<LoadMarketOptions, 'waitMs'> = {},
): Promise<MarketData | null> {
  try {
    const positions = await db
      .select({ ticker: portfolioPositions.ticker })
      .from(portfolioPositions)
      .where(eq(portfolioPositions.planId, planId));
    return await loadMarketData(db, { today, tickers: positions.map((position) => position.ticker), ...options });
  } catch (error) {
    console.error('[market] Falha ao carregar dados de mercado:', error);
    return null;
  }
}
