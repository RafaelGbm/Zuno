import { describe, expect, it } from 'vitest';
import { addMonths, annualCycle, monthsBetween, referenceMonthFor } from './calendar';

describe('addMonths', () => {
  it('soma e subtrai meses atravessando o ano', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2027-04', 13)).toBe('2028-05');
  });

  it('recusa mês inválido', () => {
    expect(() => addMonths('2027-13', 1)).toThrow(RangeError);
    expect(() => addMonths('jan/2027', 1)).toThrow(RangeError);
  });
});

describe('monthsBetween', () => {
  it('conta meses entre duas datas', () => {
    expect(monthsBetween('2027-04', '2028-05')).toBe(13);
    expect(monthsBetween('2028-05', '2027-04')).toBe(-13);
  });
});

describe('referenceMonthFor', () => {
  it('a partir do dia de virada, conta para o mês seguinte', () => {
    expect(referenceMonthFor('2027-01-30', 25)).toBe('2027-02');
    expect(referenceMonthFor('2027-01-25', 25)).toBe('2027-02');
    expect(referenceMonthFor('2026-12-28', 25)).toBe('2027-01');
  });

  it('antes do dia de virada, conta para o próprio mês', () => {
    expect(referenceMonthFor('2027-02-05', 25)).toBe('2027-02');
    expect(referenceMonthFor('2027-01-24', 25)).toBe('2027-01');
  });

  it('recusa data ou dia de virada inválidos', () => {
    expect(() => referenceMonthFor('30/01/2027', 25)).toThrow(RangeError);
    expect(() => referenceMonthFor('2027-01-30', 0)).toThrow(RangeError);
  });
});

describe('annualCycle', () => {
  it('conta os meses até o vencimento, incluindo o atual', () => {
    expect(annualCycle('2027-01', 3)).toEqual({ start: '2026-04', due: '2027-03', monthsLeft: 3 });
  });

  it('no mês do vencimento, ainda é o ciclo que vence nele', () => {
    expect(annualCycle('2027-03', 3)).toEqual({ start: '2026-04', due: '2027-03', monthsLeft: 1 });
  });

  it('depois do vencimento, começa o ciclo do ano seguinte', () => {
    expect(annualCycle('2027-04', 3)).toEqual({ start: '2027-04', due: '2028-03', monthsLeft: 12 });
    expect(annualCycle('2027-12', 1)).toEqual({ start: '2027-02', due: '2028-01', monthsLeft: 2 });
  });

  it('recusa mês de vencimento inválido', () => {
    expect(() => annualCycle('2027-01', 13)).toThrow(RangeError);
    expect(() => annualCycle('2027-01', 0)).toThrow(RangeError);
  });
});
