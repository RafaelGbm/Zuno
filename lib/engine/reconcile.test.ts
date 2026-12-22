import { describe, expect, it } from 'vitest';
import { latestOffset, reconcileBalance, reportOffsets } from './reconcile';

const JAN = '2027-01-10T12:00:00.000Z';
const FEB = '2027-02-10T12:00:00.000Z';
const MAR = '2027-03-10T12:00:00.000Z';

describe('reportOffsets', () => {
  it('o offset é o saldo informado menos o saldo das transferências naquele momento', () => {
    const offsets = reportOffsets(
      100_000,
      [
        { at: JAN, amount: 35_000 },
        { at: MAR, amount: 35_000 },
      ],
      [{ at: FEB, value: 137_000 }],
    );
    // Até fevereiro: 100.000 + 35.000 = 135.000; informou 137.000 → rendeu 2.000.
    expect(offsets).toEqual([{ at: FEB, value: 137_000, book: 135_000, offset: 2_000, sincePrevious: 2_000 }]);
  });

  it('cada saldo informado mostra quanto rendeu desde o anterior', () => {
    const offsets = reportOffsets(
      0,
      [
        { at: JAN, amount: 100_000 },
        { at: FEB, amount: 100_000 },
      ],
      // Fora de ordem de propósito.
      [
        { at: MAR, value: 203_500 },
        { at: '2027-01-20T12:00:00.000Z', value: 101_000 },
      ],
    );
    expect(offsets.map((report) => [report.offset, report.sincePrevious])).toEqual([
      [1_000, 1_000],
      [3_500, 2_500],
    ]);
  });

  it('transferência no mesmo instante do saldo informado já está nele', () => {
    const offsets = reportOffsets(0, [{ at: JAN, amount: 50_000 }], [{ at: JAN, value: 50_000 }]);
    expect(offsets[0]?.offset).toBe(0);
  });

  it('saldo menor que o das transferências (resgate, uso da meta) dá offset negativo', () => {
    const offsets = reportOffsets(0, [{ at: JAN, amount: 750_000 }], [{ at: FEB, value: 0 }]);
    expect(latestOffset(offsets)).toBe(-750_000);
  });

  it('funciona com quantidade (cotas da carteira)', () => {
    const offsets = reportOffsets(10, [{ at: JAN, amount: 2 }], [{ at: FEB, value: 12.5 }]);
    expect(offsets[0]?.offset).toBeCloseTo(0.5);
  });
});

describe('reconcileBalance', () => {
  it('sem saldo informado, é só o das transferências', () => {
    expect(reconcileBalance(10_000, [{ at: JAN, amount: 5_000 }], [])).toEqual({
      book: 15_000,
      real: 15_000,
      gained: 0,
      lastReport: null,
    });
  });

  it('saldo real = transferências até hoje + último offset (as feitas depois do saldo informado somam)', () => {
    const result = reconcileBalance(
      0,
      [
        { at: JAN, amount: 100_000 },
        { at: MAR, amount: 100_000 },
      ],
      [{ at: FEB, value: 102_000 }],
    );
    expect(result).toMatchObject({ book: 200_000, real: 202_000, gained: 2_000 });
    expect(result.lastReport?.at).toBe(FEB);
  });

  it('pendentes entram no saldo comprometido', () => {
    const result = reconcileBalance(0, [{ at: JAN, amount: 100_000 }], [{ at: FEB, value: 101_000 }], 35_000);
    expect(result).toMatchObject({ book: 135_000, real: 136_000 });
  });

  it('nunca fica negativo', () => {
    const result = reconcileBalance(0, [{ at: JAN, amount: 10_000 }, { at: MAR, amount: -20_000 }], [{ at: FEB, value: 10_000 }]);
    expect(result.real).toBe(0);
  });
});
