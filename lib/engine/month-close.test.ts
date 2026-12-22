import { describe, expect, it } from 'vitest';
import { closeMonth, contributionStreak } from './month-close';

describe('contributionStreak', () => {
  it('conta os meses seguidos com aporte até o mês', () => {
    expect(contributionStreak(['2026-11', '2026-12', '2027-01'], '2027-01')).toEqual({ months: 3, includesMonth: true });
  });

  it('mês ainda sem aporte: conta até o anterior, sem quebrar a sequência', () => {
    expect(contributionStreak(['2026-11', '2026-12'], '2027-01')).toEqual({ months: 2, includesMonth: false });
  });

  it('um mês sem aporte no meio quebra a sequência', () => {
    expect(contributionStreak(['2026-10', '2026-12', '2027-01'], '2027-01')).toEqual({ months: 2, includesMonth: true });
    expect(contributionStreak([], '2027-01')).toEqual({ months: 0, includesMonth: false });
  });
});

describe('closeMonth', () => {
  const base = { month: '2027-01', contributionMonths: ['2026-12', '2027-01'], overdueLines: [] };

  it('soma planejado e feito por grupo, na ordem gastos → reserva → metas → carteira → financiamento', () => {
    const close = closeMonth({
      ...base,
      lines: [
        { destination: 'portfolio', amount: 20_000, status: 'pending' },
        { destination: 'expense', amount: 50_000, status: 'done' },
        { destination: 'expense', amount: 30_000, status: 'done' },
        { destination: 'emergency_fund', amount: 35_000, status: 'done' },
        { destination: 'goal', amount: 315_000, status: 'done' },
      ],
    });
    expect(close.status).toBe('partial');
    expect(close).toMatchObject({ planned: 450_000, done: 430_000, contributed: 350_000 });
    expect(close.doneShare).toBeCloseTo(430_000 / 450_000);
    expect(close.groups).toEqual([
      { group: 'expenses', planned: 80_000, done: 80_000 },
      { group: 'emergency_fund', planned: 35_000, done: 35_000 },
      { group: 'goals', planned: 315_000, done: 315_000 },
      { group: 'portfolio', planned: 20_000, done: 0 },
    ]);
    expect(close.streak).toEqual({ months: 2, includesMonth: true });
  });

  it('parcela e custos do financiamento não contam como aporte; amortização conta', () => {
    const close = closeMonth({
      ...base,
      lines: [
        { destination: 'loan_installment', amount: 117_000, status: 'done' },
        { destination: 'loan_costs', amount: 120_000, status: 'done' },
        { destination: 'loan_amortization', amount: 40_000, status: 'done' },
      ],
    });
    expect(close.status).toBe('done');
    expect(close.contributed).toBe(40_000);
    expect(close.groups).toEqual([{ group: 'loan', planned: 277_000, done: 277_000 }]);
  });

  it('sem entrada no mês e nada feito', () => {
    expect(closeMonth({ ...base, lines: [] }).status).toBe('no_income');
    expect(
      closeMonth({ ...base, lines: [{ destination: 'goal', amount: 1_000, status: 'pending' }] }).status,
    ).toBe('pending');
  });

  it('agrupa as pendências de meses anteriores (e ignora as do próprio mês)', () => {
    const close = closeMonth({
      ...base,
      lines: [],
      overdueLines: [
        { month: '2026-12', amount: 20_000 },
        { month: '2026-11', amount: 5_000 },
        { month: '2026-12', amount: 1_000 },
        { month: '2027-01', amount: 9_000 },
      ],
    });
    expect(close.overdue).toEqual([
      { month: '2026-11', count: 1, amount: 5_000 },
      { month: '2026-12', count: 2, amount: 21_000 },
    ]);
  });
});
