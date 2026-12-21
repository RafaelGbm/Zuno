import { describe, expect, it } from 'vitest';
import cdi from './fixtures/bcb-12-cdi.json';
import selic from './fixtures/bcb-432-selic.json';
import ipca from './fixtures/bcb-433-ipca.json';
import {
  accumulateLast12,
  annualizeDailyPercent,
  brDateToIso,
  fetchBcbRates,
  isoMinusDays,
  isoToBrDate,
  latestUpTo,
  parseSgs,
  sgsUrl,
} from './bcb';
import { MarketFetchError } from './types';

/** `fetch` falso: responde cada série do SGS com a fixture correspondente. */
function fakeFetch(overrides: Partial<Record<'432' | '12' | '433', unknown>> = {}) {
  const bodies: Record<string, unknown> = { '432': selic, '12': cdi, '433': ipca, ...overrides };
  const calls: string[] = [];
  const impl = async (url: string) => {
    calls.push(url);
    const series = /bcdata\.sgs\.(\d+)/.exec(url)?.[1] ?? '';
    const body = bodies[series];
    if (body instanceof Response) return body;
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { impl, calls };
}

describe('datas do SGS', () => {
  it('converte entre dd/MM/aaaa e ISO e subtrai dias', () => {
    expect(brDateToIso('18/12/2026')).toBe('2026-12-18');
    expect(isoToBrDate('2026-12-18')).toBe('18/12/2026');
    expect(isoMinusDays('2027-01-05', 15)).toBe('2026-12-21');
  });

  it('monta a URL por intervalo de datas', () => {
    expect(sgsUrl(12, '2026-12-06', '2026-12-21')).toBe(
      'https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=06/12/2026&dataFinal=21/12/2026',
    );
  });
});

describe('parseSgs', () => {
  it('lê a resposta real do BCB', () => {
    const points = parseSgs(cdi);
    expect(points.at(-1)).toEqual({ date: '2026-12-18', value: 0.050788 });
  });

  it('recusa formato inesperado', () => {
    expect(() => parseSgs({ erro: 'x' })).toThrow(MarketFetchError);
    expect(() => parseSgs([{ data: '2026-12-18', valor: '1' }])).toThrow(MarketFetchError);
  });

  it('ignora datas futuras da meta Selic', () => {
    const future = [...selic, { data: '27/01/2027', valor: '13.25' }];
    expect(latestUpTo(parseSgs(future), '2026-12-21')).toEqual({ date: '2026-12-21', value: 13.75 });
  });
});

describe('conversões', () => {
  it('CDI diário de 0,050788% dá 13,65% a.a. em 252 dias úteis', () => {
    expect(annualizeDailyPercent(0.050788)).toBeCloseTo(0.1365, 4);
  });

  it('IPCA acumula os últimos 12 meses', () => {
    const points = parseSgs(ipca);
    const expected = points.slice(-12).reduce((acc, point) => acc * (1 + point.value / 100), 1) - 1;
    expect(accumulateLast12(points)).toBeCloseTo(expected, 10);
    expect(accumulateLast12(points.slice(-11))).toBeNull();
  });
});

describe('fetchBcbRates', () => {
  it('busca Selic, CDI e IPCA e usa a data do último CDI', async () => {
    const { impl, calls } = fakeFetch();
    const result = await fetchBcbRates('2026-12-21', impl);

    expect(calls).toHaveLength(3);
    expect(calls.every((url) => url.includes('dataFinal=21/12/2026'))).toBe(true);
    expect(result.date).toBe('2026-12-18');
    expect(result.values.selicAnnual).toBe(0.1375);
    expect(result.values.cdiAnnual).toBeCloseTo(0.1365, 4);
    expect(result.values.ipca12m).toBeGreaterThan(0);
  });

  it('sem IPCA, segue com ipca12m nulo', async () => {
    const { impl } = fakeFetch({ '433': new Response('', { status: 500 }) });
    const result = await fetchBcbRates('2026-12-21', impl);
    expect(result.values.ipca12m).toBeNull();
  });

  it('sem CDI, falha', async () => {
    const { impl } = fakeFetch({ '12': new Response(null, { status: 304 }) });
    await expect(fetchBcbRates('2026-12-21', impl)).rejects.toBeInstanceOf(MarketFetchError);
  });
});
