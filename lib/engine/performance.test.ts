import { describe, expect, it } from 'vitest';
import { compoundFlows, portfolioPerformance } from './performance';

describe('compoundFlows', () => {
  it('cada aporte rende do mês dele até o mês anterior ao atual', () => {
    const rates = { '2027-01': 0.01, '2027-02': 0.01, '2027-03': 0.01 };
    // 100.000 em jan rende jan e fev; 100.000 em fev rende só fev; o de mar ainda não rendeu.
    const value = compoundFlows(
      [
        { month: '2027-01', amount: 100_000 },
        { month: '2027-02', amount: 100_000 },
        { month: '2027-03', amount: 100_000 },
      ],
      rates,
      '2027-03',
    );
    expect(value).toBe(Math.round(100_000 * 1.01 * 1.01 + 100_000 * 1.01 + 100_000));
  });

  it('mês sem taxa usa a do último mês conhecido', () => {
    const value = compoundFlows([{ month: '2027-01', amount: 100_000 }], { '2027-01': 0.01 }, '2027-04');
    expect(value).toBe(Math.round(100_000 * 1.01 ** 3));
  });

  it('sem nenhuma taxa: null; sem aportes: zero', () => {
    expect(compoundFlows([{ month: '2027-01', amount: 100_000 }], {}, '2027-04')).toBeNull();
    expect(compoundFlows([], {}, '2027-04')).toBe(0);
  });
});

describe('portfolioPerformance', () => {
  it('compara o valor de hoje com o aportado, o CDI e o IPCA', () => {
    const flows = [
      { month: '2027-01', amount: 100_000 },
      { month: '2027-02', amount: 100_000 },
    ];
    const result = portfolioPerformance({
      flows,
      value: 210_000,
      cdi: { '2027-01': 0.01, '2027-02': 0.01 },
      ipca: { '2027-01': 0.004, '2027-02': 0.004 },
      until: '2027-03',
    });
    expect(result).toMatchObject({ invested: 200_000, value: 210_000, gain: 10_000 });
    expect(result.gainShare).toBeCloseTo(0.05);
    expect(result.cdiValue).toBe(Math.round(100_000 * 1.01 ** 2 + 100_000 * 1.01));
    expect(result.ipcaValue).toBe(Math.round(100_000 * 1.004 ** 2 + 100_000 * 1.004));
  });

  it('sem aporte, a rentabilidade é zero', () => {
    const result = portfolioPerformance({ flows: [], value: 0, cdi: {}, ipca: {}, until: '2027-03' });
    expect(result).toMatchObject({ invested: 0, gain: 0, gainShare: 0, cdiValue: 0 });
  });
});
