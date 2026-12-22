import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import type { DbOrTx } from '../db/client';
import { marketSnapshots } from '../db/schema';
import { todayIso } from '../dates';
import { addMonths } from '../engine/calendar';
import type { MonthlyRates } from '../engine/performance';
import type { YearMonth } from '../engine/types';
import { parseSgs, sgsUrl } from './bcb';
import { fetchJson } from './http';
import type { FetchLike } from './types';

/*
 * CDI e IPCA mês a mês (BCB SGS 4391 e 433, em % no mês), para comparar a carteira.
 * Cache em `market_snapshots` (kind "rate", chaves cdi_month e ipca_month, data = dia 1 do
 * mês, valor como fração). Mês fechado não muda; só se busca o que falta, uma vez por dia.
 */

export const MONTHLY_SERIES = { cdi: 4391, ipca: 433 } as const;
export const MONTHLY_KEYS = { cdi: 'cdi_month', ipca: 'ipca_month' } as const;
type SeriesName = keyof typeof MONTHLY_SERIES;

/** Pausa depois de uma falha antes de tentar a mesma série de novo (por processo). */
const RETRY_AFTER_MS = 10 * 60 * 1000;
const failures = new Map<SeriesName, number>();

export interface MonthlyRateRow {
  key: string;
  value: number;
  referenceDate: string;
  fetchedAt: Date;
}

export interface MonthlyMarketRates {
  cdi: MonthlyRates;
  ipca: MonthlyRates;
}

/** Linhas do cache → taxas por mês. Puro. */
export function monthlyRatesFromRows(rows: readonly MonthlyRateRow[]): MonthlyMarketRates {
  const result: { cdi: Record<YearMonth, number>; ipca: Record<YearMonth, number> } = { cdi: {}, ipca: {} };
  for (const row of rows) {
    const month = row.referenceDate.slice(0, 7);
    if (row.key === MONTHLY_KEYS.cdi) result.cdi[month] = row.value;
    else if (row.key === MONTHLY_KEYS.ipca) result.ipca[month] = row.value;
  }
  return result;
}

/** Meses fechados de `from` até o mês anterior a `current`. Puro. */
export function closedMonths(from: YearMonth, current: YearMonth): YearMonth[] {
  const months: YearMonth[] = [];
  for (let month = from; month < current; month = addMonths(month, 1)) months.push(month);
  return months;
}

/**
 * Precisa buscar a série? Só se falta algum mês fechado e ela ainda não foi buscada hoje
 * (o IPCA do mês anterior só sai por volta do dia 10). Puro.
 */
export function needsFetch(rows: readonly MonthlyRateRow[], key: string, months: readonly YearMonth[], today: string): boolean {
  const own = rows.filter((row) => row.key === key);
  const have = new Set(own.map((row) => row.referenceDate.slice(0, 7)));
  if (months.every((month) => have.has(month))) return false;
  return !own.some((row) => todayIso(row.fetchedAt) === today);
}

const round6 = (value: number) => Number(value.toFixed(6));

async function fetchSeries(name: SeriesName, from: YearMonth, today: string, fetchImpl: FetchLike) {
  const json = await fetchJson('bcb', sgsUrl(MONTHLY_SERIES[name], `${from}-01`, today), fetchImpl);
  return parseSgs(json).map((point) => ({
    planId: null,
    kind: 'rate' as const,
    key: MONTHLY_KEYS[name],
    value: round6(point.value / 100),
    change30d: null,
    referenceDate: `${point.date.slice(0, 7)}-01`,
    source: 'bcb',
  }));
}

/**
 * CDI e IPCA mensais de `from` até hoje. Nunca lança: sem rede, devolve o que estiver no
 * cache (e a comparação mostra só o que der).
 */
export async function loadMonthlyRates(
  db: DbOrTx,
  options: { from: YearMonth; today: string; fetchImpl?: FetchLike; now?: () => number },
): Promise<MonthlyMarketRates> {
  const { from, today } = options;
  const current = today.slice(0, 7);
  const keys = Object.values(MONTHLY_KEYS);
  try {
    const read = () =>
      db
        .select({
          key: marketSnapshots.key,
          value: marketSnapshots.value,
          referenceDate: marketSnapshots.referenceDate,
          fetchedAt: marketSnapshots.fetchedAt,
        })
        .from(marketSnapshots)
        .where(
          and(
            isNull(marketSnapshots.planId),
            eq(marketSnapshots.kind, 'rate'),
            inArray(marketSnapshots.key, keys),
            gte(marketSnapshots.referenceDate, `${from}-01`),
          ),
        );
    const rows = await read();
    const months = closedMonths(from, current);
    const now = options.now ?? Date.now;
    const stale = (Object.keys(MONTHLY_SERIES) as SeriesName[]).filter((name) => {
      const failedAt = failures.get(name);
      const resting = failedAt !== undefined && now() - failedAt < RETRY_AFTER_MS;
      return !resting && needsFetch(rows, MONTHLY_KEYS[name], months, today);
    });
    if (stale.length === 0) return monthlyRatesFromRows(rows);

    const fetched = await Promise.all(
      stale.map((name) =>
        fetchSeries(name, from, today, options.fetchImpl ?? fetch).catch((error: unknown) => {
          failures.set(name, now());
          console.warn(`[market] Série mensal ${name} indisponível:`, error);
          return [];
        }),
      ),
    );
    // O mês corrente vem parcial: guarda só os meses fechados. Regravar os que já existiam
    // atualiza o fetched_at, e a série não é buscada de novo hoje.
    const inserts = fetched.flat().filter((row) => row.referenceDate.slice(0, 7) < current);
    if (inserts.length === 0) return monthlyRatesFromRows(rows);

    await db
      .insert(marketSnapshots)
      .values(inserts)
      .onConflictDoUpdate({
        target: [marketSnapshots.planId, marketSnapshots.kind, marketSnapshots.key, marketSnapshots.referenceDate],
        set: { value: sql`excluded.value`, fetchedAt: sql`now()` },
      });
    return monthlyRatesFromRows(await read());
  } catch (error) {
    console.error('[market] Falha ao carregar CDI e IPCA mensais:', error);
    return { cdi: {}, ipca: {} };
  }
}
