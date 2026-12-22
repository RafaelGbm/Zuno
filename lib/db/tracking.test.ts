import { describe, expect, it } from 'vitest';
import { toMonthSpending, wealthAdjustments } from './tracking';

describe('toMonthSpending', () => {
  it('só os gastos com valor informado viram comparação', () => {
    const spending = toMonthSpending('2027-01', [
      { ruleId: 'lazer', label: 'Lazer', planned: 30_000, actual: 42_000 },
      { ruleId: 'mercado', label: 'Mercado', planned: 80_000, actual: null },
    ]);
    expect(spending.month).toBe('2027-01');
    expect(spending.checks).toEqual([
      { ruleId: 'lazer', label: 'Lazer', planned: 30_000, actual: 42_000, status: 'over', over: 12_000, left: 0 },
    ]);
  });
});

describe('wealthAdjustments', () => {
  const report = (at: string, offset: number) => ({ at, value: 0, book: 0, offset, sincePrevious: offset });

  it('cada saldo informado vira um ajuste no mês dele, no horário de Brasília', () => {
    const adjustments = wealthAdjustments({
      // 01/02 às 01h UTC ainda é 31/01 em Brasília.
      emergency: { offset: 2_000, reports: [report('2027-02-01T01:00:00.000Z', 1_000), report('2027-03-10T12:00:00.000Z', 2_000)] },
      goals: { studio: { offset: -300_000, reports: [report('2027-03-10T12:00:00.000Z', -300_000)] } },
      portfolio: { equities: { offset: 0.5, reports: [report('2027-03-10T12:00:00.000Z', 0.5)] } },
    });
    expect(adjustments).toEqual([
      { month: '2027-01', key: 'emergency_fund', group: 'emergency_fund', offset: 1_000 },
      { month: '2027-03', key: 'emergency_fund', group: 'emergency_fund', offset: 2_000 },
      { month: '2027-03', key: 'goal:studio', group: 'goals', offset: -300_000 },
    ]);
  });
});
