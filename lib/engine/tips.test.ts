import { describe, expect, it } from 'vitest';
import type { MarketRates } from './fixed-income';
import { nextPortfolioSlot, splitPortfolioContribution } from './portfolio';
import { activeLoan, buildPositions, GOAL_IDS } from './test-fixtures';
import { buildMonthlyTips, summarizeTips, type TipGoal, type TipLine, type TipsInput, TIPS_DISCLAIMER } from './tips';

const RATES: MarketRates = { selicAnnual: 0.1375, cdiAnnual: 0.1365, ipca12m: 0.045 };

const STUDIO: TipGoal = {
  id: GOAL_IDS.studio,
  name: 'Home studio',
  kind: 'savings',
  target: 750_000,
  saved: 350_000,
  plannedEnd: null,
  projectedMonth: '2027-03',
};

const CAR_PAYOFF: TipGoal = {
  id: GOAL_IDS.carPayoff,
  name: 'Quitação do carro',
  kind: 'loan_payoff',
  target: 3_600_000,
  saved: 0,
  plannedEnd: null,
  projectedMonth: null,
};

function line(overrides: Partial<TipLine> & Pick<TipLine, 'destination' | 'amount' | 'label'>): TipLine {
  return { goalId: null, portfolio: null, ...overrides };
}

function input(overrides: Partial<TipsInput> = {}): TipsInput {
  return {
    month: '2027-01',
    lines: [],
    goals: [STUDIO, CAR_PAYOFF],
    emergency: { balance: 35_000, target: 600_000 },
    loan: null,
    monthlyGoalContribution: 350_000,
    rates: RATES,
    portfolioMode: 'rebalance',
    portfolioChanges: [],
    extraIncome: 0,
    ...overrides,
  };
}

describe('buildMonthlyTips: reserva', () => {
  it('reserva primeiro, com liquidez diária e a comparação de rendimento', () => {
    const { tips } = buildMonthlyTips(
      input({ lines: [line({ destination: 'emergency_fund', amount: 35_000, label: 'Reserva de emergência' })] }),
    );

    expect(tips).toHaveLength(1);
    const tip = tips[0]!;
    expect(tip).toMatchObject({ rule: 'reserve_first', destination: 'emergency_fund', amount: 35_000 });
    expect(tip.product).toMatch(/^Tesouro Selic ou CDB com liquidez diária/);
    expect(tip.why).toContain('6% da meta');
    expect(tip.detail).toMatchObject({ kind: 'fixed_income', chosen: 'tesouro_selic', days: 365 });
    if (tip.detail?.kind === 'fixed_income') {
      expect(tip.detail.quotes.map((quote) => quote.product).sort()).toEqual(['cdb', 'savings', 'tesouro_selic']);
    }
  });

  it('avisa quando o valor completa a reserva', () => {
    const { tips } = buildMonthlyTips(
      input({
        emergency: { balance: 600_000, target: 600_000 },
        lines: [line({ destination: 'emergency_fund', amount: 35_000, label: 'Reserva de emergência' })],
      }),
    );
    expect(tips[0]?.why).toContain('chega à meta');
  });

  it('duas entradas no mês viram uma dica só', () => {
    const reserve = line({ destination: 'emergency_fund', amount: 20_000, label: 'Reserva de emergência' });
    const { tips } = buildMonthlyTips(input({ lines: [reserve, { ...reserve, amount: 15_000 }] }));
    expect(tips).toHaveLength(1);
    expect(tips[0]?.amount).toBe(35_000);
  });
});

describe('buildMonthlyTips: dinheiro com data', () => {
  const studioLine = line({ destination: 'goal', amount: 350_000, label: 'Home studio', goalId: GOAL_IDS.studio });

  it('menos de 9 meses: liquidez diária', () => {
    const { tips } = buildMonthlyTips(input({ lines: [studioLine], goals: [{ ...STUDIO, plannedEnd: '2027-05' }] }));
    const tip = tips[0]!;

    expect(tip).toMatchObject({ rule: 'dated_money', destination: 'goal', label: 'Home studio' });
    expect(tip.product).toContain('liquidez diária');
    expect(tip.why).toContain('daqui a 5 meses');
    expect(tip.detail).toMatchObject({ kind: 'fixed_income', projection: { until: '2027-05', months: 5 } });
  });

  it('dois anos: LCI/LCA isenta rende mais e vence até a data da meta', () => {
    const { tips } = buildMonthlyTips(input({ lines: [studioLine], goals: [{ ...STUDIO, plannedEnd: '2028-12' }] }));
    const tip = tips[0]!;

    expect(tip.product).toMatch(/^LCI\/LCA com vencimento até dez/);
    expect(tip.why).toContain('LCI/LCA rende');
    if (tip.detail?.kind !== 'fixed_income') throw new Error('esperava o comparativo');
    expect(tip.detail.chosen).toBe('lci_lca');
    expect(tip.detail.projection?.netBalance).toBeGreaterThan(tip.detail.projection?.contributed ?? Infinity);
  });

  it('entre 9 e 12 meses: LCI/LCA ainda não serve (carência)', () => {
    const { tips } = buildMonthlyTips(input({ lines: [studioLine], goals: [{ ...STUDIO, plannedEnd: '2027-10' }] }));
    expect(tips[0]?.product).not.toContain('LCI');
    if (tips[0]?.detail?.kind === 'fixed_income') expect(tips[0].detail.chosen).not.toBe('lci_lca');
  });

  it('sem data planejada usa a previsão do motor', () => {
    const { tips } = buildMonthlyTips(input({ lines: [studioLine] }));
    expect(tips[0]?.why).toContain('mar/2027');
  });

  it('sem dados de mercado: dica sem números', () => {
    const { tips } = buildMonthlyTips(
      input({ rates: null, lines: [studioLine], goals: [{ ...STUDIO, plannedEnd: '2028-12' }] }),
    );
    expect(tips[0]).toMatchObject({ rule: 'dated_money', detail: null });
    expect(tips[0]?.product).toContain('LCI/LCA');
  });

  it('dinheiro para o financiamento que ainda não começou fica líquido', () => {
    const { tips } = buildMonthlyTips(
      input({ lines: [line({ destination: 'goal', amount: 350_000, label: 'Quitação do carro', goalId: GOAL_IDS.carPayoff })] }),
    );
    expect(tips[0]?.product).toContain('liquidez diária');
    expect(tips[0]?.why).toContain('amortizar o financiamento');
  });
});

describe('buildMonthlyTips: dívida cara', () => {
  it('juros do financiamento maiores que a renda fixa: amortizar', () => {
    const loan = activeLoan({ balance: 3_000_000 });
    const { tips } = buildMonthlyTips(
      input({
        loan,
        lines: [
          line({ destination: 'loan_installment', amount: 117_000, label: 'Parcela do financiamento' }),
          line({ destination: 'loan_amortization', amount: 500_000, label: 'Quitação do carro', goalId: GOAL_IDS.carPayoff }),
        ],
      }),
    );

    expect(tips).toHaveLength(1);
    const tip = tips[0]!;
    expect(tip).toMatchObject({ rule: 'debt_first', product: 'Amortização com redução de prazo', amount: 500_000 });
    expect(tip.why).toContain('amortizar vale mais que investir');
    if (tip.detail?.kind !== 'debt') throw new Error('esperava o detalhe da dívida');
    expect(tip.detail.loanMonthlyRate).toBeGreaterThan(tip.detail.investMonthlyRate);
    expect(tip.detail.monthsCut).toBeGreaterThan(0);
    expect(tip.detail.interestSaved).toBeGreaterThan(0);
  });

  it('financiamento barato: avisa que guardar renderia mais', () => {
    const { tips } = buildMonthlyTips(
      input({
        loan: activeLoan({ monthlyRate: 0.004 }),
        lines: [line({ destination: 'loan_amortization', amount: 100_000, label: 'Quitação do carro' })],
      }),
    );
    expect(tips[0]?.why).toContain('vale rever o plano');
  });
});

describe('buildMonthlyTips: carteira', () => {
  it('a dica segue a sugestão do checklist', () => {
    const suggestion = nextPortfolioSlot([], buildPositions(), 20_000);
    const { tips, notes } = buildMonthlyTips(
      input({ lines: [line({ destination: 'portfolio', amount: 20_000, label: 'Carteira de longo prazo', portfolio: suggestion })] }),
    );

    expect(tips[0]).toMatchObject({ rule: 'portfolio_quarters', product: 'Tesouro Selic (Caixa)', why: suggestion.reason });
    expect(notes.map((note) => note.rule)).toContain('discipline');
  });

  it('oportunidade vira a tag "Caixa para oportunidades"', () => {
    const opportunity = { slot: 'equities' as const, change30d: -0.15 };
    const suggestion = nextPortfolioSlot([], buildPositions(), 20_000, { opportunity });
    const { tips, notes } = buildMonthlyTips(
      input({
        emergency: { balance: 600_000, target: 600_000 },
        portfolioChanges: [{ ...opportunity, ticker: 'BOVA11' }],
        lines: [line({ destination: 'portfolio', amount: 20_000, label: 'Carteira de longo prazo', portfolio: suggestion })],
      }),
    );

    expect(tips[0]).toMatchObject({ rule: 'opportunity', detail: { kind: 'portfolio', change30d: -0.15 } });
    expect(notes.some((note) => note.rule === 'opportunity')).toBe(false);
  });

  it('modo dividir: uma dica por parte e a queda vira só um aviso', () => {
    const parts = splitPortfolioContribution([], buildPositions(), 200_000);
    const { tips, notes } = buildMonthlyTips(
      input({
        portfolioMode: 'split',
        emergency: { balance: 600_000, target: 600_000 },
        portfolioChanges: [{ slot: 'reits', change30d: -0.12, ticker: 'XFIX11' }],
        lines: parts.map((part) =>
          line({ destination: 'portfolio', amount: part.contribution, label: `Carteira · ${part.label}`, portfolio: part }),
        ),
      }),
    );

    expect(tips.map((tip) => tip.rule)).toEqual(['portfolio_quarters', 'portfolio_quarters', 'portfolio_quarters', 'portfolio_quarters']);
    expect(notes.find((note) => note.rule === 'opportunity')?.text).toContain('Dividir entre as 4');
  });

  it('queda com a reserva incompleta: o aporte segue o plano', () => {
    const { notes } = buildMonthlyTips(input({ portfolioChanges: [{ slot: 'reits', change30d: -0.2, ticker: 'XFIX11' }] }));
    expect(notes.find((note) => note.rule === 'opportunity')?.text).toContain('reserva ainda não está completa');
  });
});

describe('buildMonthlyTips: geral', () => {
  it('gastos, parcela e custos não viram dica; ordem do método', () => {
    const suggestion = nextPortfolioSlot([], buildPositions(), 20_000);
    const { tips } = buildMonthlyTips(
      input({
        lines: [
          line({ destination: 'expense', amount: 50_000, label: 'Dízimo' }),
          line({ destination: 'portfolio', amount: 20_000, label: 'Carteira de longo prazo', portfolio: suggestion }),
          line({ destination: 'goal', amount: 350_000, label: 'Home studio', goalId: GOAL_IDS.studio }),
          line({ destination: 'emergency_fund', amount: 35_000, label: 'Reserva de emergência' }),
        ],
      }),
    );
    expect(tips.map((tip) => tip.rule)).toEqual(['reserve_first', 'dated_money', 'portfolio_quarters']);
  });

  it('renda extra lembra que acelera a meta da vez', () => {
    const { notes } = buildMonthlyTips(
      input({
        extraIncome: 100_000,
        lines: [line({ destination: 'goal', amount: 90_000, label: 'Home studio', goalId: GOAL_IDS.studio })],
      }),
    );
    // O Intl separa "R$" do número com espaço não separável.
    expect(notes.find((note) => note.rule === 'extra_income')?.text.replace(/\s/g, ' ')).toBe(
      'A renda extra de R$ 1.000 foi para a meta da vez (Home studio): ela acelera o plano.',
    );
  });

  it('sem divisão no mês, sem dicas', () => {
    expect(buildMonthlyTips(input())).toEqual({ tips: [], notes: [] });
    expect(TIPS_DISCLAIMER).toContain('Não é recomendação de investimento');
  });
});

describe('buildMonthlyTips: gastar bem', () => {
  const spending = {
    month: '2026-12',
    checks: [
      { ruleId: 'lazer', label: 'Lazer', planned: 30_000, actual: 42_000, status: 'over' as const, over: 12_000, left: 0 },
      { ruleId: 'mercado', label: 'Mercado', planned: 80_000, actual: 70_000, status: 'within' as const, over: 0, left: 10_000 },
    ],
  };

  it('gasto acompanhado que passou no mês anterior vira um aviso sem julgamento', () => {
    const { notes } = buildMonthlyTips(input({ previousSpending: spending }));
    const spendNotes = notes.filter((note) => note.rule === 'spend_well');
    expect(spendNotes).toHaveLength(1);
    expect(spendNotes[0]?.text.replace(/\s/g, ' ')).toBe(
      'Em dezembro, Lazer passou R$ 120 do planejado (R$ 420 de R$ 300). Acontece: vale ficar de olho neste mês ou ajustar o valor no plano.',
    );
  });

  it('sem gasto real informado, sem aviso', () => {
    const { notes } = buildMonthlyTips(input({ previousSpending: null }));
    expect(notes.some((note) => note.rule === 'spend_well')).toBe(false);
  });
});

describe('summarizeTips', () => {
  it('resume em uma linha', () => {
    const tips = buildMonthlyTips(
      input({
        lines: [
          line({ destination: 'emergency_fund', amount: 35_000, label: 'Reserva de emergência' }),
          line({ destination: 'goal', amount: 350_000, label: 'Home studio', goalId: GOAL_IDS.studio }),
        ],
      }),
    );
    expect(summarizeTips(tips).replace(/\s/g, ' ')).toBe('2 dicas: Reserva primeiro (R$ 350), Dinheiro com data (R$ 3.500).');
    expect(summarizeTips({ tips: [], notes: [] })).toBe('Sem dicas neste mês.');
  });
});
