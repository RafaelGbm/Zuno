import { describe, expect, it } from 'vitest';
import { allocate } from './allocate';
import { buildChecklist } from './describe';
import { buildPlan, buildPositions, buildState } from './test-fixtures';

const plain = (text: string) => text.replace(/\s/g, ' ');

describe('buildChecklist', () => {
  it('transforma a divisão do salário em instruções', () => {
    const plan = buildPlan();
    const result = allocate({ amount: 500_000, kind: 'salary' }, plan, buildState());
    const items = buildChecklist(result, {
      goals: plan.goals,
      portfolioHistory: [],
      portfolioPositions: buildPositions(),
      portfolioMode: 'rebalance',
      portfolioOpportunity: null,
    });

    expect(items.map((item) => plain(item.instruction))).toEqual([
      'Separar R$ 500 para Dízimo',
      'Separar R$ 150 para Custos do dia a dia',
      'Separar R$ 300 para Lazer',
      'Transferir R$ 350 para a reserva de emergência',
      'Comprar 0,01 título de Tesouro Selic (R$ 190) e deixar R$ 10 na corretora',
      'Transferir R$ 3.500 para CDB liquidez diária da meta Home studio',
    ]);
    expect(items.find((item) => item.destination === 'portfolio')?.portfolio?.slot).toBe('cash');
    expect(items.filter((item) => item.destination !== 'portfolio').every((item) => item.portfolio === null)).toBe(true);
  });

  it('carteira acumulando vira "deixar na corretora"', () => {
    const plan = buildPlan();
    const result = allocate({ amount: 500_000, kind: 'salary' }, plan, buildState());
    const items = buildChecklist(result, {
      goals: plan.goals,
      portfolioHistory: [{ month: '2027-04', slot: 'international', amount: 20_000, spent: 0 }],
      portfolioPositions: buildPositions({ cash: 0.01, reits: 19, equities: 1 }),
      portfolioMode: 'rebalance',
      portfolioOpportunity: null,
    });

    const portfolio = items.find((item) => item.destination === 'portfolio');
    expect(plain(portfolio?.instruction ?? '')).toBe('Deixar R$ 200 na corretora, juntando para comprar IVVB11');
  });

  it('no modo dividir, a carteira vira um item por parte e a soma não muda', () => {
    const plan = buildPlan();
    const result = allocate({ amount: 500_000, kind: 'salary' }, plan, buildState());
    const items = buildChecklist(result, {
      goals: plan.goals,
      portfolioHistory: [],
      portfolioPositions: buildPositions(),
      portfolioMode: 'split',
      portfolioOpportunity: null,
    });

    const portfolio = items.filter((item) => item.destination === 'portfolio');
    expect(portfolio.map((item) => [item.label, item.amount])).toEqual([
      ['Carteira · Caixa', 5_000],
      ['Carteira · FIIs', 5_000],
      ['Carteira · Ações', 5_000],
      ['Carteira · Exterior', 5_000],
    ]);
    expect(plain(portfolio[1]?.instruction ?? '')).toBe('Comprar 4 cotas de XFIX11 (R$ 44) e deixar R$ 6 na corretora');
    expect(plain(portfolio[3]?.instruction ?? '')).toBe('Deixar R$ 50 na corretora, juntando para comprar IVVB11');
    expect(items.reduce((sum, item) => sum + item.amount, 0)).toBe(500_000);
    expect(items.map((item) => item.destination)).toEqual([
      'expense', 'expense', 'expense', 'emergency_fund', 'portfolio', 'portfolio', 'portfolio', 'portfolio', 'goal',
    ]);
  });
});
