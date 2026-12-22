import { describe, expect, it } from 'vitest';
import { emptyBalances } from './mappers';
import { applyReconciliation, buildReconciliation, EMPTY_RECONCILIATION } from './reconciliation';

const JAN = '2027-01-10T12:00:00.000Z';
const FEB = '2027-02-10T12:00:00.000Z';
const MAR = '2027-03-10T12:00:00.000Z';

describe('buildReconciliation', () => {
  it('calcula o offset de cada destino com saldo informado, a partir do saldo de antes do app', () => {
    const reconciliation = buildReconciliation({
      initial: { emergency: 100_000, goals: { studio: 50_000 }, portfolio: { equities: 10 } },
      movements: [
        { target: 'emergency_fund', at: JAN, amount: 35_000 },
        { target: 'goal', goalId: 'studio', at: JAN, amount: 350_000 },
        { target: 'goal', goalId: 'car', at: JAN, amount: 1_000 },
        { target: 'portfolio', slot: 'equities', at: JAN, amount: 2 },
        { target: 'emergency_fund', at: MAR, amount: 35_000 },
      ],
      reports: [
        { target: 'emergency_fund', at: FEB, value: 137_000 },
        { target: 'goal', goalId: 'studio', at: FEB, value: 404_000 },
        { target: 'portfolio', slot: 'equities', at: FEB, value: 12.25 },
      ],
    });

    expect(reconciliation.emergency?.offset).toBe(2_000);
    expect(reconciliation.goals.studio?.offset).toBe(4_000);
    // Meta sem saldo informado não aparece.
    expect(reconciliation.goals.car).toBeUndefined();
    expect(reconciliation.portfolio.equities?.offset).toBeCloseTo(0.25);
    expect(reconciliation.portfolio.cash).toBeUndefined();
  });

  it('sem saldos informados, nada muda', () => {
    expect(buildReconciliation({ initial: { emergency: 0, goals: {}, portfolio: {} }, movements: [], reports: [] })).toEqual(
      EMPTY_RECONCILIATION,
    );
  });
});

describe('applyReconciliation', () => {
  it('soma os offsets aos saldos das transferências', () => {
    const balances = emptyBalances();
    balances.emergency = 70_000;
    balances.goals.studio = 350_000;
    balances.portfolioQuantity.equities = 2;

    applyReconciliation(balances, {
      emergency: { offset: 2_000, reports: [] },
      goals: { studio: { offset: 4_000, reports: [] }, car: { offset: -500, reports: [] } },
      portfolio: { equities: { offset: 0.25, reports: [] } },
    });

    expect(balances.emergency).toBe(72_000);
    expect(balances.goals).toEqual({ studio: 354_000, car: -500 });
    expect(balances.portfolioQuantity.equities).toBeCloseTo(2.25);
  });
});
