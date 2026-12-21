import { describe, expect, it } from 'vitest';
import { allocate, annualExpenseQuota, emptyMonthToDate, monthlyBudget } from './allocate';
import { activeLoan, amountsByLabel, buildPlan, buildState, GOAL_IDS, TEST_MONTH } from './test-fixtures';
import type { AllocationResult, AllocationRule, EnginePlan, MonthToDate } from './types';

const sum = (result: AllocationResult) => result.lines.reduce((total, line) => total + line.amount, 0);

/** Converte as linhas de uma divisão em cotas já usadas no mês, como o banco faria. */
function monthToDateFrom(result: AllocationResult): MonthToDate {
  const mtd: MonthToDate = emptyMonthToDate(TEST_MONTH);
  for (const line of result.lines) {
    if (line.ruleId) mtd.byRule[line.ruleId] = (mtd.byRule[line.ruleId] ?? 0) + line.amount;
    if (line.destination === 'loan_installment') mtd.loanInstallment += line.amount;
    if (line.destination === 'loan_costs') mtd.loanCosts += line.amount;
  }
  return mtd;
}

describe('allocate: salário', () => {
  it('divide R$ 5.000 conforme o plano', () => {
    const result = allocate({ amount: 500_000, kind: 'salary' }, buildPlan(), buildState());

    expect(amountsByLabel(result.lines)).toEqual({
      Dízimo: 50_000,
      'Custos do dia a dia': 15_000,
      Lazer: 30_000,
      'Reserva de emergência': 35_000,
      'Carteira de longo prazo': 20_000,
      'Home studio': 350_000,
    });
    expect(sum(result)).toBe(500_000);
    expect(result.currentGoalId).toBe(GOAL_IDS.studio);
    expect(result.completedGoalIds).toEqual([]);
    expect(result.lines.map((line) => line.destination)).toEqual([
      'expense',
      'expense',
      'expense',
      'emergency_fund',
      'portfolio',
      'goal',
    ]);
  });

  it('PJ e estágio em dias diferentes somam a mesma divisão do mês', () => {
    const plan = buildPlan();
    const pj = allocate({ amount: 350_000, kind: 'salary' }, plan, buildState());
    expect(amountsByLabel(pj.lines)).toEqual({
      Dízimo: 35_000,
      'Custos do dia a dia': 15_000,
      Lazer: 30_000,
      'Reserva de emergência': 35_000,
      'Carteira de longo prazo': 20_000,
      'Home studio': 215_000,
    });

    const internship = allocate(
      { amount: 150_000, kind: 'salary' },
      plan,
      buildState({
        monthToDate: monthToDateFrom(pj),
        goalBalances: { [GOAL_IDS.studio]: 215_000 },
        emergencyBalance: 35_000,
      }),
    );
    expect(amountsByLabel(internship.lines)).toEqual({ Dízimo: 15_000, 'Home studio': 135_000 });

    const month = amountsByLabel([...pj.lines, ...internship.lines]);
    expect(month['Home studio']).toBe(350_000);
    expect(month['Dízimo']).toBe(50_000);
  });

  it('salário menor que as cotas preenche por prioridade e avisa o que faltou', () => {
    const result = allocate({ amount: 60_000, kind: 'salary' }, buildPlan(), buildState());

    expect(amountsByLabel(result.lines)).toEqual({
      Dízimo: 6_000,
      'Custos do dia a dia': 15_000,
      Lazer: 30_000,
      'Reserva de emergência': 9_000,
    });
    expect(sum(result)).toBe(60_000);
    expect(result.notes.some((note) => note.includes('Reserva de emergência'))).toBe(true);
    expect(result.notes.some((note) => note.includes('Carteira de longo prazo'))).toBe(true);
  });

  it('gasto novo cadastrado sai do que vai para as metas', () => {
    const plan = buildPlan({ extraExpenses: [{ id: 'gym', label: 'Academia', amount: 10_000 }] });
    const result = allocate({ amount: 500_000, kind: 'salary' }, plan, buildState());

    expect(amountsByLabel(result.lines)).toMatchObject({ Academia: 10_000, 'Home studio': 340_000 });
    expect(sum(result)).toBe(500_000);
    expect(monthlyBudget(plan, 500_000).goals).toBe(340_000);
  });
});

describe('allocate: renda extra', () => {
  it('R$ 1.000 de renda extra: dízimo de R$ 100 e R$ 900 para a meta da vez', () => {
    const result = allocate({ amount: 100_000, kind: 'extra' }, buildPlan(), buildState());

    expect(amountsByLabel(result.lines)).toEqual({ Dízimo: 10_000, 'Home studio': 90_000 });
    expect(result.lines[1]?.reason).toContain('Renda extra');
  });

  it('não consome as cotas fixas do mês', () => {
    const result = allocate(
      { amount: 100_000, kind: 'extra' },
      buildPlan(),
      buildState({ monthToDate: emptyMonthToDate(TEST_MONTH) }),
    );
    expect(result.lines.some((line) => line.label === 'Lazer' || line.label === 'Custos do dia a dia')).toBe(false);
    expect(result.lines.some((line) => line.destination === 'emergency_fund')).toBe(false);
  });

  it('sem gasto em porcentagem (sem dízimo), a renda extra vai inteira para a meta da vez', () => {
    const result = allocate({ amount: 100_000, kind: 'extra' }, buildPlan({ withoutTithe: true }), buildState());
    expect(amountsByLabel(result.lines)).toEqual({ 'Home studio': 100_000 });
  });

  it('arredonda o dízimo para o centavo e mantém a soma exata', () => {
    const result = allocate({ amount: 123_457, kind: 'extra' }, buildPlan(), buildState());
    expect(result.lines[0]?.amount).toBe(12_346);
    expect(sum(result)).toBe(123_457);
  });
});

describe('allocate: metas em sequência', () => {
  it('meta concluída com sobra: o resto vai para a próxima e a meta da vez muda', () => {
    const result = allocate(
      { amount: 500_000, kind: 'salary' },
      buildPlan(),
      buildState({ goalBalances: { [GOAL_IDS.studio]: 700_000 } }),
    );

    expect(amountsByLabel(result.lines)).toMatchObject({ 'Home studio': 50_000, 'Entrada do carro': 300_000 });
    expect(result.completedGoalIds).toEqual([GOAL_IDS.studio]);
    expect(result.currentGoalId).toBe(GOAL_IDS.carDownPayment);
    const studioLine = result.lines.find((line) => line.goalId === GOAL_IDS.studio);
    expect(studioLine?.reason).toContain('Conclui a meta');
  });

  it('com todas as metas concluídas, o restante vai para a carteira', () => {
    const result = allocate(
      { amount: 500_000, kind: 'salary' },
      buildPlan(),
      buildState({
        goalBalances: { [GOAL_IDS.studio]: 750_000, [GOAL_IDS.carDownPayment]: 5_400_000 },
        loan: activeLoan({ status: 'paid', balance: 0 }),
      }),
    );

    expect(result.currentGoalId).toBeNull();
    expect(amountsByLabel(result.lines)['Carteira de longo prazo']).toBe(370_000);
    expect(sum(result)).toBe(500_000);
  });
});

describe('allocate: reserva de emergência', () => {
  it('reserva cheia: a cota dela vai para a meta da vez', () => {
    const result = allocate(
      { amount: 500_000, kind: 'salary' },
      buildPlan(),
      buildState({ emergencyBalance: 600_000 }),
    );

    expect(result.lines.some((line) => line.destination === 'emergency_fund')).toBe(false);
    expect(amountsByLabel(result.lines)['Home studio']).toBe(385_000);
    expect(result.notes.some((note) => note.includes('Reserva completa'))).toBe(true);
  });

  it('reserva quase cheia: completa a meta e manda o resto para a meta da vez', () => {
    const result = allocate(
      { amount: 500_000, kind: 'salary' },
      buildPlan(),
      buildState({ emergencyBalance: 580_000 }),
    );

    expect(amountsByLabel(result.lines)).toMatchObject({ 'Reserva de emergência': 20_000, 'Home studio': 365_000 });
  });

  it('sem segundo alvo, a meta da reserva não muda quando o financiamento começa', () => {
    const result = allocate(
      { amount: 500_000, kind: 'salary' },
      buildPlan({ targetAfterLoan: null }),
      buildState({
        emergencyBalance: 600_000,
        goalBalances: { [GOAL_IDS.studio]: 750_000, [GOAL_IDS.carDownPayment]: 5_400_000 },
        loan: activeLoan(),
      }),
    );
    expect(result.lines.some((line) => line.destination === 'emergency_fund')).toBe(false);
  });

  it('com o financiamento ativo, a meta da reserva sobe para R$ 20.000', () => {
    const result = allocate(
      { amount: 500_000, kind: 'salary' },
      buildPlan(),
      buildState({
        emergencyBalance: 600_000,
        goalBalances: { [GOAL_IDS.studio]: 750_000, [GOAL_IDS.carDownPayment]: 5_400_000 },
        loan: activeLoan(),
      }),
    );

    expect(amountsByLabel(result.lines)['Reserva de emergência']).toBe(35_000);
  });
});

describe('allocate: gastos', () => {
  it('sem dízimo, os 10% ficam para a meta da vez', () => {
    const result = allocate({ amount: 500_000, kind: 'salary' }, buildPlan({ withoutTithe: true }), buildState());
    expect(result.lines.some((line) => line.label === 'Dízimo')).toBe(false);
    expect(amountsByLabel(result.lines)['Home studio']).toBe(400_000);
  });

  it('gasto em porcentagem não tem cota mensal: vale para cada entrada', () => {
    const plan = buildPlan();
    const first = allocate({ amount: 200_000, kind: 'salary' }, plan, buildState());
    const second = allocate(
      { amount: 300_000, kind: 'salary' },
      plan,
      buildState({ monthToDate: monthToDateFrom(first), emergencyBalance: 35_000 }),
    );
    expect(amountsByLabel(first.lines)['Dízimo']).toBe(20_000);
    expect(amountsByLabel(second.lines)['Dízimo']).toBe(30_000);
  });

  it('o gasto em porcentagem respeita a ordem da lista quando falta dinheiro', () => {
    const plan = buildPlan();
    // Dízimo depois do lazer: com R$ 300, os gastos fixos levam tudo e falta o dízimo.
    const tithe = plan.rules.shift();
    if (tithe) plan.rules.splice(2, 0, tithe);
    const result = allocate({ amount: 30_000, kind: 'salary' }, plan, buildState());
    expect(amountsByLabel(result.lines)).toEqual({ 'Custos do dia a dia': 15_000, Lazer: 15_000 });
    expect(result.notes.some((note) => note.includes('Dízimo'))).toBe(true);
  });
});

describe('allocate: financiamento do carro', () => {
  const goalsDone = { [GOAL_IDS.studio]: 750_000, [GOAL_IDS.carDownPayment]: 5_400_000 };

  it('salário paga parcela, custos e amortiza o restante', () => {
    const result = allocate(
      { amount: 500_000, kind: 'salary' },
      buildPlan(),
      buildState({ goalBalances: goalsDone, emergencyBalance: 600_000, loan: activeLoan({ balance: 3_000_000 }) }),
    );

    const byDestination = Object.fromEntries(result.lines.map((line) => [line.destination, line.amount]));
    expect(byDestination).toMatchObject({
      loan_installment: 117_000,
      loan_costs: 120_000,
      loan_amortization: 113_000,
    });
    expect(sum(result)).toBe(500_000);
    expect(result.currentGoalId).toBe(GOAL_IDS.carPayoff);
  });

  it('renda extra vai direto para amortização', () => {
    const result = allocate(
      { amount: 100_000, kind: 'extra' },
      buildPlan(),
      buildState({ goalBalances: goalsDone, loan: activeLoan() }),
    );

    expect(result.lines.map((line) => [line.destination, line.amount])).toEqual([
      ['expense', 10_000],
      ['loan_amortization', 90_000],
    ]);
  });

  it('amortização que passa do saldo quita o financiamento e o resto vai para a carteira', () => {
    const result = allocate(
      { amount: 100_000, kind: 'extra' },
      buildPlan(),
      buildState({ goalBalances: goalsDone, loan: activeLoan({ balance: 50_000 }) }),
    );

    expect(result.lines.map((line) => [line.destination, line.amount])).toEqual([
      ['expense', 10_000],
      ['loan_amortization', 50_000],
      ['portfolio', 40_000],
    ]);
    expect(result.completedGoalIds).toEqual([GOAL_IDS.carPayoff]);
    expect(result.currentGoalId).toBeNull();
  });

  it('antes de o financiamento começar, a meta de quitação guarda dinheiro', () => {
    const result = allocate(
      { amount: 500_000, kind: 'salary' },
      buildPlan(),
      buildState({ goalBalances: goalsDone }),
    );

    const line = result.lines.find((item) => item.goalId === GOAL_IDS.carPayoff);
    expect(line).toMatchObject({ destination: 'goal', amount: 350_000 });
    expect(line?.reason).toContain('amortizar');
  });
});

describe('allocate: validações', () => {
  it('recusa valor zero, negativo ou com fração de centavo', () => {
    const plan = buildPlan();
    expect(() => allocate({ amount: 0, kind: 'extra' }, plan, buildState())).toThrow(RangeError);
    expect(() => allocate({ amount: -100, kind: 'extra' }, plan, buildState())).toThrow(RangeError);
    expect(() => allocate({ amount: 10.5, kind: 'extra' }, plan, buildState())).toThrow(RangeError);
  });

  it('recusa plano sem a regra "Metas" no fim', () => {
    const plan = buildPlan();
    plan.rules = plan.rules.filter((rule) => rule.kind !== 'goals');
    expect(() => allocate({ amount: 1_000, kind: 'extra' }, plan, buildState())).toThrow(/Metas/);
  });

  it('a soma das linhas é sempre igual à entrada', () => {
    const plan = buildPlan();
    for (const amount of [1, 99, 1_001, 45_678, 500_000, 1_234_567]) {
      for (const kind of ['salary', 'extra'] as const) {
        expect(sum(allocate({ amount, kind }, plan, buildState()))).toBe(amount);
      }
    }
  });
});

describe('monthlyBudget', () => {
  it('mês típico do plano: R$ 3.500 para as metas', () => {
    expect(monthlyBudget(buildPlan(), 500_000)).toEqual({
      expenses: 95_000,
      emergencyFund: 35_000,
      portfolio: 20_000,
      goals: 350_000,
    });
  });
});

describe('allocate: conta anual', () => {
  const IPVA: Extract<AllocationRule, { mode: 'annual' }> = {
    id: 'ipva',
    kind: 'expense',
    label: 'IPVA',
    mode: 'annual',
    annualAmount: 240_000,
    dueMonth: 3,
  };

  /** Plano de exemplo com o IPVA (R$ 2.400 em março) depois dos gastos fixos. */
  function planWithIpva(): EnginePlan {
    const plan = buildPlan();
    const emergencyIndex = plan.rules.findIndex((rule) => rule.kind === 'emergency_fund');
    plan.rules.splice(emergencyIndex, 0, IPVA);
    return plan;
  }

  it('junta o que falta dividido pelos meses até o vencimento', () => {
    // Janeiro, vence em março: 3 meses para juntar R$ 2.400.
    const result = allocate({ amount: 500_000, kind: 'salary' }, planWithIpva(), buildState());

    expect(amountsByLabel(result.lines)).toMatchObject({ IPVA: 80_000, 'Home studio': 270_000 });
    expect(result.lines.find((line) => line.label === 'IPVA')?.reason).toContain('vence em mar');
    expect(sum(result)).toBe(500_000);
  });

  it('desconta o que já foi juntado no ciclo', () => {
    const monthToDate = { ...emptyMonthToDate(TEST_MONTH), annualSaved: { ipva: 60_000 } };
    expect(annualExpenseQuota(IPVA, monthToDate)).toBe(60_000);

    const result = allocate({ amount: 500_000, kind: 'salary' }, planWithIpva(), buildState({ monthToDate }));
    expect(amountsByLabel(result.lines).IPVA).toBe(60_000);
  });

  it('arredonda para cima para o valor estar pronto no vencimento', () => {
    const quota = annualExpenseQuota({ ...IPVA, annualAmount: 100_000 }, emptyMonthToDate(TEST_MONTH));
    expect(quota).toBe(33_334);
  });

  it('conta já juntada não pede mais nada', () => {
    const monthToDate = { ...emptyMonthToDate(TEST_MONTH), annualSaved: { ipva: 240_000 } };
    const result = allocate({ amount: 500_000, kind: 'salary' }, planWithIpva(), buildState({ monthToDate }));
    expect(result.lines.some((line) => line.label === 'IPVA')).toBe(false);
  });

  it('outro salário no mesmo mês não junta de novo', () => {
    const plan = planWithIpva();
    const first = allocate({ amount: 300_000, kind: 'salary' }, plan, buildState());
    const second = allocate({ amount: 200_000, kind: 'salary' }, plan, buildState({ monthToDate: monthToDateFrom(first) }));

    expect(amountsByLabel(first.lines).IPVA).toBe(80_000);
    expect(second.lines.some((line) => line.label === 'IPVA')).toBe(false);
  });

  it('renda extra não junta para conta anual', () => {
    const result = allocate({ amount: 100_000, kind: 'extra' }, planWithIpva(), buildState());
    expect(result.lines.some((line) => line.label === 'IPVA')).toBe(false);
  });

  it('entra no mês típico como 1/12 do valor', () => {
    expect(monthlyBudget(planWithIpva(), 500_000)).toMatchObject({ expenses: 115_000, goals: 330_000 });
  });
});
