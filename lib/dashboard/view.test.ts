import { describe, expect, it } from 'vitest';
import { buildPositions } from '../engine/test-fixtures';
import { type ChecklistRow, toTipLine } from './view';

const ROW: ChecklistRow = {
  id: 'a',
  incomeId: 'i',
  month: '2027-01',
  destination: 'portfolio',
  label: 'Carteira de longo prazo',
  amount: 20_000,
  instruction: 'Comprar 1 cota de BOVA11 (R$ 150) e deixar R$ 50 na corretora',
  reason: 'Aporte mensal da carteira de longo prazo. BOVA11 caiu 15% em 30 dias.',
  status: 'pending',
  goalId: null,
  portfolioSlot: 'equities',
  portfolioQuantity: 1,
  portfolioSpend: 15_000,
  portfolioPick: 'opportunity',
};

describe('toTipLine', () => {
  it('refaz a sugestão da carteira com o que a linha gravada guarda', () => {
    expect(toTipLine(ROW, buildPositions(), 'rebalance')).toEqual({
      destination: 'portfolio',
      amount: 20_000,
      label: 'Carteira de longo prazo',
      goalId: null,
      portfolio: {
        slot: 'equities',
        pick: 'opportunity',
        label: 'Ações',
        ticker: 'BOVA11',
        unitLabel: 'cota',
        mode: 'buy',
        quantity: 1,
        spend: 15_000,
        reason: ROW.reason,
      },
    });
  });

  it('linha antiga sem motivo: vale o modo da carteira; acumulando quando não comprou', () => {
    const old = { ...ROW, portfolioPick: null, portfolioQuantity: 0, portfolioSpend: 0 };
    expect(toTipLine(old, buildPositions(), 'split').portfolio).toMatchObject({ pick: 'split', mode: 'accumulate' });
    expect(toTipLine(old, buildPositions(), 'rebalance').portfolio?.pick).toBe('rebalance');
  });

  it('linha fora da carteira não tem sugestão', () => {
    const goal = { ...ROW, destination: 'goal' as const, goalId: 'g', portfolioSlot: null, portfolioPick: null };
    expect(toTipLine(goal, buildPositions(), 'rebalance').portfolio).toBeNull();
  });
});
