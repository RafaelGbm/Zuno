import { describe, expect, it } from 'vitest';
import {
  accumulatedCash,
  carryBySlot,
  nextPortfolioSlot,
  pickOpportunity,
  portfolioGaps,
  splitByTarget,
  splitPortfolioContribution,
} from './portfolio';
import { buildPositions } from './test-fixtures';
import type { PortfolioContribution, PortfolioSlot } from './types';

describe('nextPortfolioSlot', () => {
  it('carteira zerada começa pela Caixa (Tesouro Selic)', () => {
    const suggestion = nextPortfolioSlot([], buildPositions(), 20_000);

    expect(suggestion).toMatchObject({
      slot: 'cash',
      ticker: 'Tesouro Selic',
      mode: 'buy',
      quantity: 0.01,
      spend: 19_000,
      carryOver: 1_000,
    });
    expect(suggestion.reason).toContain('abre o rodízio');
  });

  it('com aportes pequenos, segue o rodízio Caixa → FIIs → Ações → Exterior e acumula quando a cota é cara', () => {
    const history: PortfolioContribution[] = [];
    const quantities: Partial<Record<PortfolioSlot, number>> = {};
    const sequence: Array<[PortfolioSlot, 'buy' | 'accumulate']> = [];

    for (let month = 1; month <= 6; month++) {
      const suggestion = nextPortfolioSlot(history, buildPositions(quantities), 20_000);
      sequence.push([suggestion.slot, suggestion.mode]);
      history.push({ month: `2027-0${month}`, slot: suggestion.slot, amount: 20_000, spent: suggestion.spend });
      quantities[suggestion.slot] = (quantities[suggestion.slot] ?? 0) + suggestion.quantity;
    }

    expect(sequence).toEqual([
      ['cash', 'buy'],
      ['reits', 'buy'],
      ['equities', 'buy'],
      ['international', 'accumulate'],
      ['international', 'buy'],
      // Fechado o ciclo, a regra dos 25% assume: Ações (R$ 150) é a parte mais atrás.
      ['equities', 'buy'],
    ]);
  });

  it('vai para a parte mais abaixo dos 25%', () => {
    // Caixa R$ 1.900, FIIs R$ 2.200, Ações R$ 600, Exterior R$ 2.100.
    const positions = buildPositions({ cash: 0.1, reits: 200, equities: 4, international: 5 });
    const suggestion = nextPortfolioSlot([{ month: '2027-06', slot: 'cash', amount: 20_000, spent: 20_000 }], positions, 20_000);

    expect(suggestion.slot).toBe('equities');
    expect(suggestion.reason).toContain('mais abaixo dos 25%');
  });

  it('usa o saldo acumulado da corretora junto com o aporte', () => {
    const history: PortfolioContribution[] = [{ month: '2027-01', slot: 'cash', amount: 20_000, spent: 19_000 }];
    const suggestion = nextPortfolioSlot(history, buildPositions({ cash: 0.01 }), 20_000);

    expect(accumulatedCash(history)).toBe(1_000);
    expect(suggestion.available).toBe(21_000);
    expect(suggestion).toMatchObject({ slot: 'reits', quantity: 19, spend: 20_900, carryOver: 100 });
  });

  it('acumulando para uma cota, a parte não muda até conseguir comprar', () => {
    const history: PortfolioContribution[] = [{ month: '2027-04', slot: 'international', amount: 20_000, spent: 0 }];
    // Caixa com 1 título (R$ 19.000) seria a parte mais acima: mesmo assim o Exterior continua.
    const stillShort = nextPortfolioSlot(history, buildPositions({ cash: 1 }), 20_000);
    expect(stillShort).toMatchObject({ slot: 'international', mode: 'accumulate', available: 40_000, carryOver: 40_000 });
    expect(stillShort.reason).toContain('acumula');

    const enough = nextPortfolioSlot(history, buildPositions({ cash: 1 }), 30_000);
    expect(enough).toMatchObject({ slot: 'international', mode: 'buy', quantity: 1, spend: 42_000, carryOver: 8_000 });
  });

  it('recusa carteira vazia ou aporte inválido', () => {
    expect(() => nextPortfolioSlot([], [], 20_000)).toThrow();
    expect(() => nextPortfolioSlot([], buildPositions(), -1)).toThrow(RangeError);
  });
});

describe('splitByTarget', () => {
  it('divide pelas porcentagens e a soma bate com o valor', () => {
    const shares = splitByTarget(300_000, buildPositions());
    expect(shares.map((share) => share.amount)).toEqual([75_000, 75_000, 75_000, 75_000]);

    const odd = splitByTarget(1_003, buildPositions());
    expect(odd.map((share) => share.amount)).toEqual([253, 250, 250, 250]);
    expect(odd.reduce((sum, share) => sum + share.amount, 0)).toBe(1_003);
  });

  it('respeita alvos diferentes e deixa de fora a parte com 0%', () => {
    const parts = [
      { slot: 'cash' as const, targetBp: 4_000 },
      { slot: 'reits' as const, targetBp: 0 },
      { slot: 'equities' as const, targetBp: 3_000 },
      { slot: 'international' as const, targetBp: 3_000 },
    ];
    expect(splitByTarget(100_000, parts).map((share) => [share.part.slot, share.amount])).toEqual([
      ['cash', 40_000],
      ['equities', 30_000],
      ['international', 30_000],
    ]);
  });

  it('recusa valor inválido ou carteira sem alvo', () => {
    expect(() => splitByTarget(-1, buildPositions())).toThrow(RangeError);
    expect(() => splitByTarget(100, [{ slot: 'cash', targetBp: 0 }])).toThrow(RangeError);
  });
});

describe('splitPortfolioContribution (modo dividir)', () => {
  it('R$ 3.000 por mês: R$ 750 para cada parte, comprando o que cabe', () => {
    const parts = splitPortfolioContribution([], buildPositions(), 300_000);

    expect(parts.map((part) => [part.ticker, part.contribution, part.quantity, part.spend, part.carryOver])).toEqual([
      ['Tesouro Selic', 75_000, 0.03, 57_000, 18_000],
      ['XFIX11', 75_000, 68, 74_800, 200],
      ['BOVA11', 75_000, 5, 75_000, 0],
      ['IVVB11', 75_000, 1, 42_000, 33_000],
    ]);
    expect(parts[0]?.reason).toContain('25% do aporte vai para Caixa');
  });

  it('cada parte guarda o que juntou: a cota cara sai, mesmo com aporte pequeno', () => {
    const history: Parameters<typeof splitPortfolioContribution>[0] = [];
    const quantities: Partial<Record<PortfolioSlot, number>> = {};
    let firstInternational: number | null = null;

    for (let month = 1; month <= 12 && firstInternational === null; month++) {
      const parts = splitPortfolioContribution(history, buildPositions(quantities), 20_000);
      expect(parts.reduce((sum, part) => sum + part.contribution, 0)).toBe(20_000);
      for (const part of parts) {
        history.push({ month: `2027-${String(month).padStart(2, '0')}`, slot: part.slot, amount: part.contribution, spent: part.spend });
        quantities[part.slot] = (quantities[part.slot] ?? 0) + part.quantity;
        if (part.slot === 'international' && part.mode === 'buy') firstInternational = month;
      }
    }

    // R$ 50 por mês para o Exterior: a cota de R$ 420 sai no 9º mês.
    expect(firstInternational).toBe(9);
    expect(carryBySlot(history).international).toBe(3_000);
  });

  it('parte que está juntando avisa e soma o que já tinha', () => {
    const history = [{ month: '2027-01', slot: 'international' as const, amount: 40_000, spent: 0 }];
    const parts = splitPortfolioContribution(history, buildPositions(), 20_000);
    const international = parts.find((part) => part.slot === 'international');

    expect(international).toMatchObject({ mode: 'buy', contribution: 5_000, available: 45_000, spend: 42_000, carryOver: 3_000 });
    expect(international?.reason).toContain('já estavam juntando');
    expect(parts.find((part) => part.slot === 'cash')).toMatchObject({ mode: 'accumulate', available: 5_000 });
    expect(parts.find((part) => part.slot === 'cash')?.reason).toContain('fica juntando até dar');
  });
});

describe('carryBySlot', () => {
  it('na troca de modo, o saldo por parte bate com o que está parado na corretora', () => {
    // Modo método: sobrou R$ 10 da Caixa e as FIIs usaram R$ 9 dele.
    const history = [
      { month: '2027-01', slot: 'cash' as const, amount: 20_000, spent: 19_000 },
      { month: '2027-02', slot: 'reits' as const, amount: 20_000, spent: 20_900 },
    ];
    expect(accumulatedCash(history)).toBe(100);
    expect(carryBySlot(history)).toEqual({ cash: 100 });
  });
});

describe('caixa para oportunidades', () => {
  const changes = [
    { slot: 'reits' as const, change30d: -0.12 },
    { slot: 'equities' as const, change30d: -0.15 },
    { slot: 'international' as const, change30d: 0.03 },
  ];

  it('escolhe a parte de renda variável que mais caiu além de 10%', () => {
    expect(pickOpportunity(changes, buildPositions(), true)).toEqual({ slot: 'equities', change30d: -0.15 });
  });

  it('sem a reserva completa, não há oportunidade', () => {
    expect(pickOpportunity(changes, buildPositions(), false)).toBeNull();
  });

  it('queda de até 10% não conta, e a Caixa nunca é oportunidade', () => {
    expect(pickOpportunity([{ slot: 'reits', change30d: -0.09 }], buildPositions(), true)).toBeNull();
    expect(pickOpportunity([{ slot: 'cash', change30d: -0.5 }], buildPositions(), true)).toBeNull();
  });

  it('ignora parte com alvo de 0%', () => {
    const positions = buildPositions().map((position) => (position.slot === 'equities' ? { ...position, targetBp: 0 } : position));
    expect(pickOpportunity(changes, positions, true)).toEqual({ slot: 'reits', change30d: -0.12 });
  });

  it('o aporte do mês vai para a parte que caiu', () => {
    const suggestion = nextPortfolioSlot([], buildPositions(), 20_000, { opportunity: { slot: 'equities', change30d: -0.15 } });

    expect(suggestion).toMatchObject({ slot: 'equities', pick: 'opportunity', mode: 'buy', quantity: 1, spend: 15_000, carryOver: 5_000 });
    expect(suggestion.reason).toContain('caiu 15% em 30 dias');
  });

  it('vale mais que continuar juntando para outra parte', () => {
    const history = [{ month: '2027-01', slot: 'international' as const, amount: 20_000, spent: 0 }];
    const suggestion = nextPortfolioSlot(history, buildPositions(), 20_000, { opportunity: { slot: 'reits', change30d: -0.12 } });

    expect(suggestion).toMatchObject({ slot: 'reits', pick: 'opportunity', available: 40_000, quantity: 36 });
  });
});

describe('motivo da escolha (pick)', () => {
  it('marca rodízio, rebalanceamento, acumulando e dividir', () => {
    expect(nextPortfolioSlot([], buildPositions(), 20_000).pick).toBe('rotation');

    const positions = buildPositions({ cash: 0.1, reits: 200, equities: 4, international: 5 });
    const history = [{ month: '2027-06', slot: 'cash' as const, amount: 20_000, spent: 20_000 }];
    expect(nextPortfolioSlot(history, positions, 20_000).pick).toBe('rebalance');

    const accumulating = [{ month: '2027-04', slot: 'international' as const, amount: 20_000, spent: 0 }];
    expect(nextPortfolioSlot(accumulating, buildPositions({ cash: 0.01, reits: 19, equities: 1 }), 20_000).pick).toBe('accumulating');

    expect(splitPortfolioContribution([], buildPositions(), 20_000).every((part) => part.pick === 'split')).toBe(true);
  });
});

describe('portfolioGaps', () => {
  it('mostra quanto falta para cada parte chegar aos 25%', () => {
    // Caixa R$ 1.900, FIIs R$ 2.200, Ações R$ 600, Exterior R$ 2.100: total R$ 6.800, alvo R$ 1.700.
    const gaps = portfolioGaps(buildPositions({ cash: 0.1, reits: 200, equities: 4, international: 5 }));

    expect(gaps.map((gap) => [gap.slot, gap.value, gap.missing])).toEqual([
      ['cash', 190_000, 0],
      ['reits', 220_000, 0],
      ['equities', 60_000, 110_000],
      ['international', 210_000, 0],
    ]);
    expect(gaps.find((gap) => gap.slot === 'equities')?.share).toBeCloseTo(60_000 / 680_000);
  });

  it('carteira vazia: nada falta e o peso é zero', () => {
    expect(portfolioGaps(buildPositions()).every((gap) => gap.missing === 0 && gap.share === 0)).toBe(true);
  });
});
