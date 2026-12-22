import { describe, expect, it } from 'vitest';
import { closedMonths, MONTHLY_KEYS, monthlyRatesFromRows, needsFetch } from './monthly';

const row = (key: string, month: string, value: number, fetchedAt = new Date('2027-03-01T12:00:00Z')) => ({
  key,
  value,
  referenceDate: `${month}-01`,
  fetchedAt,
});

describe('séries mensais (CDI e IPCA)', () => {
  it('linhas do cache viram taxa por mês', () => {
    expect(
      monthlyRatesFromRows([row(MONTHLY_KEYS.cdi, '2027-01', 0.0112), row(MONTHLY_KEYS.ipca, '2027-01', 0.0016), row('outra', '2027-01', 9)]),
    ).toEqual({ cdi: { '2027-01': 0.0112 }, ipca: { '2027-01': 0.0016 } });
  });

  it('meses fechados vão até o anterior ao corrente', () => {
    expect(closedMonths('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(closedMonths('2027-02', '2027-02')).toEqual([]);
  });

  it('busca só se falta mês fechado e a série não foi buscada hoje', () => {
    const months = ['2027-01', '2027-02'];
    const rows = [row(MONTHLY_KEYS.ipca, '2027-01', 0.0016)];
    expect(needsFetch(rows, MONTHLY_KEYS.ipca, months, '2027-03-05')).toBe(true);
    // Já buscou hoje e o IPCA de fevereiro ainda não saiu: espera até amanhã.
    const today = [row(MONTHLY_KEYS.ipca, '2027-01', 0.0016, new Date('2027-03-05T12:00:00Z'))];
    expect(needsFetch(today, MONTHLY_KEYS.ipca, months, '2027-03-05')).toBe(false);
    const complete = [...rows, row(MONTHLY_KEYS.ipca, '2027-02', 0.0033)];
    expect(needsFetch(complete, MONTHLY_KEYS.ipca, months, '2027-03-05')).toBe(false);
  });
});
