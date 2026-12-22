import { describe, expect, it } from 'vitest';
import { contributedInYear, wealthSeries, type WealthTransfer } from './wealth';

const TRANSFERS: WealthTransfer[] = [
  { month: '2026-12', group: 'emergency_fund', amount: 35_000 },
  { month: '2027-01', group: 'emergency_fund', amount: 35_000 },
  { month: '2027-01', group: 'goals', amount: 300_000 },
  { month: '2027-02', group: 'portfolio', amount: 20_000 },
];

describe('wealthSeries', () => {
  it('um ponto por mês, acumulando o saldo de antes do app e as transferências', () => {
    const series = wealthSeries({
      initial: { emergency_fund: 100_000, goals: 0, portfolio: 50_000 },
      from: '2027-01',
      to: '2027-03',
      transfers: TRANSFERS,
      adjustments: [],
    });
    expect(series.map((point) => point.month)).toEqual(['2027-01', '2027-02', '2027-03']);
    // Dezembro (antes do primeiro mês) entra no primeiro ponto.
    expect(series[0]).toMatchObject({ emergency_fund: 170_000, goals: 300_000, portfolio: 50_000, total: 520_000, contributed: 370_000 });
    expect(series[1]).toMatchObject({ portfolio: 70_000, total: 540_000, contributed: 390_000 });
    expect(series[2]).toMatchObject({ total: 540_000, gained: 0 });
  });

  it('o rendimento informado vale do mês do saldo em diante, e o mais recente de cada destino substitui o anterior', () => {
    const series = wealthSeries({
      initial: { emergency_fund: 0, goals: 0, portfolio: 0 },
      from: '2027-01',
      to: '2027-03',
      transfers: TRANSFERS,
      adjustments: [
        { month: '2027-02', key: 'reserva', group: 'emergency_fund', offset: 1_000 },
        { month: '2027-03', key: 'reserva', group: 'emergency_fund', offset: 2_500 },
        { month: '2027-03', key: 'studio', group: 'goals', offset: -300_000 },
      ],
    });
    expect(series.map((point) => point.emergency_fund)).toEqual([70_000, 71_000, 72_500]);
    expect(series.map((point) => point.gained)).toEqual([0, 1_000, -297_500]);
    // Meta usada (saldo informado zero): o dinheiro sai do patrimônio.
    expect(series[2]?.goals).toBe(0);
  });

  it('intervalo invertido não tem pontos', () => {
    expect(
      wealthSeries({ initial: { emergency_fund: 0, goals: 0, portfolio: 0 }, from: '2027-03', to: '2027-01', transfers: [], adjustments: [] }),
    ).toEqual([]);
  });
});

describe('contributedInYear', () => {
  it('soma as transferências do ano', () => {
    expect(contributedInYear(TRANSFERS, 2027)).toBe(355_000);
    expect(contributedInYear(TRANSFERS, 2026)).toBe(35_000);
  });
});
