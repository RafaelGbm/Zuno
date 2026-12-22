import { describe, expect, it } from 'vitest';
import { checkSpending, type ExpenseRule, isTrackableExpense, plannedSpending } from './spending';

const LAZER: ExpenseRule = { id: 'lazer', kind: 'expense', label: 'Lazer', mode: 'fixed', amount: 30_000 };
const DIZIMO: ExpenseRule = { id: 'dizimo', kind: 'expense', label: 'Dízimo', mode: 'percent', percentBp: 1_000 };
const IPVA: ExpenseRule = { id: 'ipva', kind: 'expense', label: 'IPVA', mode: 'annual', annualAmount: 240_000, dueMonth: 3 };

describe('gasto real', () => {
  it('conta anual não é acompanhada', () => {
    expect([LAZER, DIZIMO, IPVA].map(isTrackableExpense)).toEqual([true, true, false]);
  });

  it('planejado = o que a divisão do mês separou; sem divisão, o fixo vale pelo cadastrado', () => {
    expect(plannedSpending(LAZER, 30_000)).toBe(30_000);
    expect(plannedSpending(DIZIMO, 52_000)).toBe(52_000);
    expect(plannedSpending(LAZER, 0)).toBe(30_000);
    expect(plannedSpending(DIZIMO, 0)).toBe(0);
  });

  it('compara com o planejado', () => {
    expect(checkSpending({ ruleId: 'lazer', label: 'Lazer', planned: 30_000, actual: 42_000 })).toMatchObject({
      status: 'over',
      over: 12_000,
      left: 0,
    });
    expect(checkSpending({ ruleId: 'lazer', label: 'Lazer', planned: 30_000, actual: 30_000 })).toMatchObject({
      status: 'within',
      over: 0,
      left: 0,
    });
    expect(checkSpending({ ruleId: 'lazer', label: 'Lazer', planned: 30_000, actual: 10_000 })).toMatchObject({
      status: 'within',
      left: 20_000,
    });
  });
});
