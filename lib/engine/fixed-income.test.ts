import { describe, expect, it } from 'vitest';
import {
  bestAvailable,
  compareFixedIncome,
  incomeTaxRate,
  iofRate,
  type MarketRates,
  projectSavings,
  quoteFixedIncome,
  savingsAnnualRate,
} from './fixed-income';

const RATES: MarketRates = { selicAnnual: 0.1, cdiAnnual: 0.1, ipca12m: 0.045 };

describe('impostos da renda fixa', () => {
  it('IR regressivo pelo tempo aplicado', () => {
    expect([1, 180, 181, 360, 361, 720, 721, 2000].map(incomeTaxRate)).toEqual([
      0.225, 0.225, 0.2, 0.2, 0.175, 0.175, 0.15, 0.15,
    ]);
  });

  it('IOF só nos primeiros 29 dias', () => {
    expect(iofRate(1)).toBe(0.96);
    expect(iofRate(10)).toBe(0.66);
    expect(iofRate(29)).toBe(0.03);
    expect(iofRate(30)).toBe(0);
  });
});

describe('quoteFixedIncome', () => {
  it('CDB 100% do CDI por 1 ano: IR de 17,5% sobre o rendimento', () => {
    expect(quoteFixedIncome('cdb', 100_000, 365, RATES)).toMatchObject({
      grossGain: 10_000,
      iof: 0,
      incomeTax: 1_750,
      custody: 0,
      netGain: 8_250,
      unavailable: null,
    });
    expect(quoteFixedIncome('cdb', 100_000, 365, RATES).netAnnual).toBeCloseTo(0.0825, 6);
  });

  it('LCI/LCA é isenta, mas tem carência', () => {
    expect(quoteFixedIncome('lci_lca', 100_000, 365, RATES)).toMatchObject({ grossGain: 9_000, netGain: 9_000, unavailable: null });
    expect(quoteFixedIncome('lci_lca', 100_000, 200, RATES).unavailable).toContain('Carência');
  });

  it('Tesouro Selic paga custódia só sobre o que passa de R$ 10 mil', () => {
    expect(quoteFixedIncome('tesouro_selic', 1_000_000, 365, RATES).custody).toBe(0);
    // R$ 20 mil: 0,20% a.a. sobre R$ 10 mil = R$ 20.
    expect(quoteFixedIncome('tesouro_selic', 2_000_000, 365, RATES)).toMatchObject({
      grossGain: 200_000,
      incomeTax: 35_000,
      custody: 2_000,
      netGain: 163_000,
    });
  });

  it('IOF entra antes do IR em resgate com menos de 30 dias', () => {
    const quote = quoteFixedIncome('cdb', 1_000_000, 10, RATES);
    expect(quote.iof).toBe(Math.round(quote.grossGain * 0.66));
    expect(quote.incomeTax).toBe(Math.round((quote.grossGain - quote.iof) * 0.225));
  });

  it('recusa prazo e valor inválidos', () => {
    expect(() => quoteFixedIncome('cdb', 100_000, 0, RATES)).toThrow(RangeError);
    expect(() => quoteFixedIncome('cdb', 10.5, 30, RATES)).toThrow(RangeError);
  });
});

describe('poupança', () => {
  it('0,5% a.m. com Selic acima de 8,5%; senão 70% da Selic', () => {
    expect(savingsAnnualRate(0.1375)).toBeCloseTo(1.005 ** 12 - 1, 10);
    expect(savingsAnnualRate(0.07)).toBeCloseTo(0.049, 10);
  });
});

describe('compareFixedIncome', () => {
  it('ordena pelo rendimento líquido e o melhor ignora o que não serve no prazo', () => {
    const rates: MarketRates = { selicAnnual: 0.1375, cdiAnnual: 0.1365, ipca12m: null };
    const longTerm = compareFixedIncome(['tesouro_selic', 'cdb', 'lci_lca', 'savings'], 500_000, 730, rates);
    expect(longTerm[0]?.product).toBe('lci_lca');
    expect(longTerm.at(-1)?.product).toBe('savings');

    const shortTerm = compareFixedIncome(['cdb', 'lci_lca'], 500_000, 200, rates);
    expect(bestAvailable(shortTerm)?.product).toBe('cdb');
  });
});

describe('projectSavings', () => {
  it('cada aporte rende pelo tempo que fica aplicado e paga o IR do seu prazo', () => {
    const projection = projectSavings('cdb', { saved: 100_000, monthly: 100_000, months: 3 }, RATES);
    const lots = [
      quoteFixedIncome('cdb', 100_000, Math.round(3 * 30.4375), RATES),
      quoteFixedIncome('cdb', 100_000, Math.round(2 * 30.4375), RATES),
      quoteFixedIncome('cdb', 100_000, Math.round(1 * 30.4375), RATES),
    ];

    expect(projection.contributed).toBe(300_000);
    expect(projection.grossBalance).toBe(300_000 + lots.reduce((sum, lot) => sum + lot.grossGain, 0));
    expect(projection.taxes).toBe(lots.reduce((sum, lot) => sum + lot.iof + lot.incomeTax, 0));
    expect(projection.netBalance).toBe(projection.grossBalance - projection.taxes);
  });

  it('isento não desconta nada', () => {
    const projection = projectSavings('lci_lca', { saved: 100_000, monthly: 50_000, months: 12 }, RATES);
    expect(projection.taxes).toBe(0);
    expect(projection.netBalance).toBeGreaterThan(projection.contributed);
  });
});
