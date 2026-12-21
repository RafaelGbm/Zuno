import { describe, expect, it } from 'vitest';
import { monthlyRateFromAnnual, priceInstallment, simulateLoan } from './loan';

const carLoan = {
  balance: 3_600_000,
  monthlyRate: 0.0197,
  installment: 117_000,
  startMonth: '2028-06',
};

describe('monthlyRateFromAnnual', () => {
  it('26,4% a.a. equivale a ~1,97% a.m.', () => {
    expect(monthlyRateFromAnnual(0.264)).toBeCloseTo(0.0197, 4);
  });
});

describe('priceInstallment', () => {
  it('R$ 36.000 em 48x a 1,97% a.m. dá parcela de ~R$ 1.170', () => {
    const installment = priceInstallment(3_600_000, 0.0197, 48);
    expect(installment).toBeGreaterThan(116_000);
    expect(installment).toBeLessThan(117_500);
  });

  it('sem juros, divide igualmente', () => {
    expect(priceInstallment(120_000, 0, 12)).toBe(10_000);
  });
});

describe('simulateLoan', () => {
  it('com R$ 1.100/mês de amortização, quita em ~20 meses', () => {
    const result = simulateLoan({ ...carLoan, extraAmortization: 110_000 });

    expect(result.months).toBe(20);
    expect(result.payoffMonth).toBe('2030-01');
    expect(result.schedule.at(-1)?.balance).toBe(0);
  });

  it('amortizar economiza juros e prazo em relação às parcelas normais', () => {
    const baseline = simulateLoan({ ...carLoan, extraAmortization: 0 });
    const withExtra = simulateLoan({ ...carLoan, extraAmortization: 110_000 });

    expect(baseline.months).toBeGreaterThanOrEqual(47);
    expect(baseline.months).toBeLessThanOrEqual(48);
    expect(withExtra.totalInterest).toBeLessThan(baseline.totalInterest / 2);
  });

  it('cada mês: juros sobre o saldo, parcela fixa e saldo decrescente', () => {
    const { schedule } = simulateLoan({ ...carLoan, extraAmortization: 110_000 });
    const first = schedule[0]!;

    expect(first.month).toBe('2028-06');
    expect(first.interest).toBe(70_920);
    expect(first.installment).toBe(117_000);
    expect(first.principal).toBe(117_000 - 70_920);
    expect(first.extra).toBe(110_000);
    expect(first.balance).toBe(3_600_000 - 46_080 - 110_000);
    for (let i = 1; i < schedule.length; i++) {
      expect(schedule[i]!.balance).toBeLessThan(schedule[i - 1]!.balance);
    }
  });

  it('total pago = saldo inicial + juros', () => {
    const result = simulateLoan({ ...carLoan, extraAmortization: 110_000 });
    expect(result.totalPaid).toBe(3_600_000 + result.totalInterest);
  });

  it('saldo zero não gera parcelas', () => {
    const result = simulateLoan({ ...carLoan, balance: 0, extraAmortization: 0 });
    expect(result.months).toBe(0);
  });

  it('erro quando a parcela não cobre os juros', () => {
    expect(() =>
      simulateLoan({ ...carLoan, installment: 50_000, extraAmortization: 0, maxMonths: 600 }),
    ).toThrow(/nunca acaba/);
  });
});
