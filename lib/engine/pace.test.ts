import { describe, expect, it } from 'vitest';
import { projectGoal } from './goals';
import { emergencyPace, goalPace, requiredMonthlyContribution } from './pace';

describe('requiredMonthlyContribution', () => {
  it('sem rendimento, divide o que falta', () => {
    expect(requiredMonthlyContribution(120_000, 0, 12, 0)).toBe(10_000);
    expect(requiredMonthlyContribution(100_000, 0, 3, 0)).toBe(33_334);
  });

  it('com rendimento, o aporte calculado bate a meta exatamente no prazo', () => {
    const monthly = requiredMonthlyContribution(1_000_000, 200_000, 18, 0.009);
    expect(projectGoal({ target: 1_000_000, saved: 200_000 }, monthly, 0.009, '2027-01')?.months).toBe(18);
    expect(projectGoal({ target: 1_000_000, saved: 200_000 }, monthly - 100, 0.009, '2027-01')?.months).toBe(19);
  });

  it('meta já coberta pede zero', () => {
    expect(requiredMonthlyContribution(100_000, 100_000, 5, 0.01)).toBe(0);
  });
});

describe('goalPace', () => {
  const base = { target: 750_000, saved: 100_000, fromMonth: '2027-01', monthlyRate: 0 };

  it('no ritmo quando a previsão cai até a data', () => {
    expect(goalPace({ ...base, plannedEnd: '2027-06', projectedMonth: '2027-05' })).toMatchObject({
      status: 'on_track',
      monthsLate: null,
    });
  });

  it('atrasada mostra os meses de atraso e quanto guardar por mês para chegar a tempo', () => {
    // De jan a jun: 6 aportes para juntar R$ 6.500.
    expect(goalPace({ ...base, plannedEnd: '2027-06', projectedMonth: '2027-08' })).toEqual({
      status: 'late',
      monthsLate: 2,
      requiredMonthly: 108_334,
    });
  });

  it('sem data planejada, só a previsão', () => {
    expect(goalPace({ ...base, plannedEnd: null, projectedMonth: '2027-08' }).status).toBe('no_date');
  });

  it('sem previsão (sem aporte), a meta está parada', () => {
    expect(goalPace({ ...base, plannedEnd: '2027-06', projectedMonth: null }).status).toBe('stalled');
  });

  it('meta batida', () => {
    expect(goalPace({ ...base, saved: 750_000, plannedEnd: '2027-06', projectedMonth: null }).status).toBe('done');
  });

  it('data já passada: sem aporte possível', () => {
    expect(goalPace({ ...base, plannedEnd: '2026-10', projectedMonth: '2027-08' }).requiredMonthly).toBeNull();
  });
});

describe('emergencyPace', () => {
  it('meses de gastos cobertos e mês previsto para completar', () => {
    expect(
      emergencyPace({ balance: 300_000, target: 600_000, monthly: 35_000, monthlyExpenses: 100_000, fromMonth: '2027-01' }),
    ).toEqual({ status: 'filling', monthsCovered: 3, targetMonths: 6, projectedMonth: '2027-09' });
  });

  it('reserva completa e reserva sem aporte', () => {
    const full = emergencyPace({ balance: 600_000, target: 600_000, monthly: 0, monthlyExpenses: 0, fromMonth: '2027-01' });
    expect(full).toEqual({ status: 'done', monthsCovered: null, targetMonths: null, projectedMonth: null });
    const stalled = emergencyPace({ balance: 0, target: 600_000, monthly: 0, monthlyExpenses: 95_000, fromMonth: '2027-01' });
    expect(stalled).toMatchObject({ status: 'stalled', monthsCovered: 0, targetMonths: 6.3 });
  });
});
