import { z } from 'zod';
import type { MarketRates } from '../engine/fixed-income';
import { fetchJson } from './http';
import { type FetchLike, MarketFetchError } from './types';

/*
 * Banco Central (SGS): https://api.bcb.gov.br/dados/serie/bcdata.sgs.{código}/dados
 * Sempre por intervalo de datas: o `ultimos/N` às vezes responde 304 sem corpo, e as
 * séries diárias exigem o filtro de datas.
 */

export const SGS_SERIES = {
  /** Meta Selic definida pelo Copom, % a.a. A série já traz as datas futuras até a próxima reunião. */
  selicTarget: 432,
  /** CDI diário, % a.d. */
  cdiDaily: 12,
  /** IPCA mensal, % no mês. */
  ipcaMonthly: 433,
} as const;

/** Dias úteis num ano, base da anualização do CDI. */
const BUSINESS_DAYS_PER_YEAR = 252;

const sgsSchema = z.array(
  z.object({
    data: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/),
    valor: z.string().regex(/^-?\d+(\.\d+)?$/),
  }),
);

export interface SgsPoint {
  /** YYYY-MM-DD */
  date: string;
  value: number;
}

/** "dd/MM/yyyy" ⇄ "YYYY-MM-DD". */
export function brDateToIso(br: string): string {
  const [day, month, year] = br.split('/');
  return `${year}-${month}-${day}`;
}

export function isoToBrDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

/** Data ISO menos N dias corridos. */
export function isoMinusDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) - days));
  return date.toISOString().slice(0, 10);
}

/** Valida a resposta do SGS e devolve os pontos em ordem de data. */
export function parseSgs(json: unknown): SgsPoint[] {
  const parsed = sgsSchema.safeParse(json);
  if (!parsed.success) throw new MarketFetchError('Resposta do BCB em formato inesperado', 'bcb');
  return parsed.data
    .map((point) => ({ date: brDateToIso(point.data), value: Number(point.valor) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Último ponto até `today` (ignora datas futuras, como as da meta Selic). */
export function latestUpTo(points: readonly SgsPoint[], today: string): SgsPoint | null {
  return points.filter((point) => point.date <= today).at(-1) ?? null;
}

/** Taxa diária em % (0,050788) → taxa anual como fração (~0,1365). */
export function annualizeDailyPercent(percentPerDay: number): number {
  return (1 + percentPerDay / 100) ** BUSINESS_DAYS_PER_YEAR - 1;
}

/** IPCA acumulado dos últimos 12 meses (fração); null com menos de 12 meses. */
export function accumulateLast12(points: readonly SgsPoint[]): number | null {
  const last = points.slice(-12);
  if (last.length < 12) return null;
  return last.reduce((acc, point) => acc * (1 + point.value / 100), 1) - 1;
}

export function sgsUrl(series: number, from: string, to: string): string {
  return `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados?formato=json&dataInicial=${isoToBrDate(from)}&dataFinal=${isoToBrDate(to)}`;
}

/** Arredonda taxas para caber em numeric(18,6) sem diferença entre o buscado e o guardado. */
function round6(value: number): number {
  return Number(value.toFixed(6));
}

/**
 * Busca Selic, CDI e IPCA. A data de referência é a do último CDI publicado. Lança
 * `MarketFetchError` se Selic ou CDI faltarem; o IPCA pode faltar (vira null).
 */
export async function fetchBcbRates(
  today: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ values: MarketRates; date: string }> {
  const recent = isoMinusDays(today, 15);
  const [selicJson, cdiJson, ipcaJson] = await Promise.all([
    fetchJson('bcb', sgsUrl(SGS_SERIES.selicTarget, recent, today), fetchImpl),
    fetchJson('bcb', sgsUrl(SGS_SERIES.cdiDaily, recent, today), fetchImpl),
    fetchJson('bcb', sgsUrl(SGS_SERIES.ipcaMonthly, isoMinusDays(today, 430), today), fetchImpl).catch(() => null),
  ]);

  const selic = latestUpTo(parseSgs(selicJson), today);
  const cdi = latestUpTo(parseSgs(cdiJson), today);
  if (!selic || !cdi) throw new MarketFetchError('BCB sem Selic ou CDI recentes', 'bcb');

  let ipca12m: number | null = null;
  try {
    ipca12m = ipcaJson === null ? null : accumulateLast12(parseSgs(ipcaJson));
  } catch {
    ipca12m = null;
  }

  return {
    values: {
      selicAnnual: round6(selic.value / 100),
      cdiAnnual: round6(annualizeDailyPercent(cdi.value)),
      ipca12m: ipca12m === null ? null : round6(ipca12m),
    },
    date: cdi.date,
  };
}
