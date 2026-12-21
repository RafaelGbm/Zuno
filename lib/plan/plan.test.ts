import { describe, expect, it } from 'vitest';
import { draftBudget, type PlanDraft, planDraftSchema, planSectionSchemas } from './draft';
import { EXAMPLE_PLAN } from './example-plan';
import { previewPlan } from './preview';
import { goalProductHint, suggestedEmergencyTarget, turnDayForPayday } from './suggestions';

const clone = (): PlanDraft => structuredClone(EXAMPLE_PLAN);
const messages = (draft: unknown) => {
  const result = planDraftSchema.safeParse(draft);
  // O Intl usa espaço fixo depois de "R$": normaliza para comparar.
  return result.success ? [] : result.error.issues.map((issue) => issue.message.replace(/\s/g, ' '));
};

describe('planDraftSchema', () => {
  it('aceita o plano de exemplo', () => {
    expect(messages(EXAMPLE_PLAN)).toEqual([]);
  });

  it('aceita plano sem dízimo, sem metas e sem reserva', () => {
    const draft = clone();
    draft.expenses = [];
    draft.goals = [];
    draft.emergencyFund = { saved: 0, target: 0, targetAfterLoan: null, monthly: 0 };
    expect(messages(draft)).toEqual([]);
  });

  it('exige pelo menos uma renda', () => {
    const draft = clone();
    draft.incomeSources = [];
    expect(messages(draft)).toContain('Cadastre pelo menos uma renda.');
  });

  it('recusa gasto em porcentagem acima de 100%', () => {
    const draft = clone();
    draft.expenses[0] = { name: 'Dízimo', mode: 'percent', percentBp: 10_001 };
    expect(messages(draft)).toContain('Use no máximo 100%.');
  });

  it('avisa quando gastos e aportes passam da renda', () => {
    const draft = clone();
    draft.expenses.push({ name: 'Aluguel', mode: 'fixed', amount: 400_000 });
    expect(messages(draft)).toContain('Gastos, reserva e carteira passam da renda em R$ 500 por mês.');
  });

  it('aceita só um financiamento por vez', () => {
    const draft = clone();
    const loanGoal = draft.goals[2];
    if (loanGoal) draft.goals.push(structuredClone(loanGoal));
    expect(messages(draft)).toContain('Por enquanto, o plano aceita um financiamento por vez.');
  });

  it('recusa parcela que não cobre os juros', () => {
    const draft = clone();
    const loanGoal = draft.goals[2];
    if (loanGoal?.kind === 'loan_payoff') loanGoal.loan.installment = 50_000;
    const result = planDraftSchema.safeParse(draft);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['goals', 2, 'loan', 'installment']);
  });

  it('recusa carteira que não soma 100%', () => {
    const draft = clone();
    const part = draft.portfolio.parts[0];
    if (part) part.targetBp = 3_000;
    expect(messages(draft)).toContain('As partes precisam somar 100% (hoje somam 105%).');
  });

  it('recusa itens repetidos (mesmo id duas vezes)', () => {
    const draft = clone();
    const id = '5b0e2f3c-9a51-4d7e-8f5e-0c1d2e3f4a5b';
    draft.expenses = [
      { id, name: 'A', mode: 'fixed', amount: 100 },
      { id, name: 'B', mode: 'fixed', amount: 100 },
    ];
    expect(messages(draft)).toContain('Há itens repetidos na lista.');
  });

  it('valida cada seção sozinha (tela Plano salva por seção)', () => {
    expect(planSectionSchemas.expenses.safeParse([{ name: '', mode: 'fixed', amount: 100 }]).success).toBe(false);
    expect(planSectionSchemas.settings.safeParse({ monthTurnDay: 32, goalMonthlyYield: 0.0085 }).success).toBe(false);
  });
});

describe('draftBudget', () => {
  it('renda de R$ 5.000 com dízimo em porcentagem deixa R$ 3.500 para as metas', () => {
    expect(draftBudget(EXAMPLE_PLAN)).toEqual({
      income: 500_000,
      expenses: 95_000,
      emergencyFund: 35_000,
      portfolio: 20_000,
      goals: 350_000,
    });
  });
});

describe('previewPlan', () => {
  it('mostra a divisão do próximo salário e a previsão das metas', () => {
    const preview = previewPlan(EXAMPLE_PLAN, '2027-01');

    expect(preview.division.map((line) => [line.label, line.amount])).toEqual([
      ['Dízimo', 50_000],
      ['Custos do dia a dia', 15_000],
      ['Lazer', 30_000],
      ['Reserva de emergência', 35_000],
      ['Carteira de longo prazo', 20_000],
      ['Home studio', 350_000],
    ]);
    expect(preview.timeline.map((entry) => [entry.name, entry.projectedMonth, entry.plannedEnd])).toEqual([
      ['Home studio', '2027-03', '2027-03'],
      ['Entrada do carro', '2028-05', '2028-05'],
      ['Quitação do carro', expect.stringMatching(/^20(29|30)-\d{2}$/), null],
    ]);
    expect(preview.emergency).toEqual({ target: 600_000, saved: 0, monthsToFill: 18 });
  });

  it('o que a pessoa já tinha guardado entra na conta', () => {
    const draft = clone();
    const studio = draft.goals[0];
    if (studio?.kind === 'savings') studio.saved = 750_000;
    draft.emergencyFund.saved = 600_000;

    const preview = previewPlan(draft, '2027-01');
    expect(preview.timeline[0]?.status).toBe('done');
    expect(preview.emergency.monthsToFill).toBe(0);
    // Reserva cheia: a cota dela vai para a meta da vez (agora a entrada do carro).
    expect(preview.division.find((line) => line.label === 'Entrada do carro')?.amount).toBe(385_000);
  });

  it('carteira dividida: uma linha por parte, somando o aporte', () => {
    const draft = clone();
    draft.portfolio.mode = 'split';
    draft.portfolio.monthly = 300_000;
    draft.incomeSources = [{ name: 'Salário', amount: 1_000_000 }];

    const portfolio = previewPlan(draft, '2027-01').division.filter((line) => line.destination === 'portfolio');
    expect(portfolio.map((line) => [line.label, line.amount])).toEqual([
      ['Carteira · Caixa', 75_000],
      ['Carteira · FIIs', 75_000],
      ['Carteira · Ações', 75_000],
      ['Carteira · Exterior', 75_000],
    ]);
  });

  it('sem renda, não divide nada', () => {
    const draft = clone();
    draft.incomeSources = [];
    expect(previewPlan(draft, '2027-01').division).toEqual([]);
  });
});

describe('sugestões', () => {
  it('salário no fim do mês conta para o mês seguinte, com folga de 5 dias', () => {
    expect(turnDayForPayday(30)).toBe(25);
    expect(turnDayForPayday(20)).toBe(15);
  });

  it('salário no começo do mês conta para o próprio mês', () => {
    expect(turnDayForPayday(5)).toBe(25);
    expect(turnDayForPayday(19)).toBe(25);
  });

  it('recusa dia inválido', () => {
    expect(() => turnDayForPayday(0)).toThrow(RangeError);
    expect(() => turnDayForPayday(32)).toThrow(RangeError);
  });

  it('reserva sugerida: 6 meses de gastos, arredondada para cima em centenas', () => {
    expect(suggestedEmergencyTarget(95_000)).toBe(570_000);
    expect(suggestedEmergencyTarget(95_050)).toBe(580_000);
    expect(suggestedEmergencyTarget(0)).toBe(0);
  });

  it('meta com prazo de 9 meses ou mais vai para CDB; prazo curto, para liquidez diária', () => {
    expect(goalProductHint({ kind: 'savings', plannedEnd: '2027-10' }, '2027-01')).toBe('CDB');
    expect(goalProductHint({ kind: 'savings', plannedEnd: '2027-09' }, '2027-01')).toBe('CDB liquidez diária');
    expect(goalProductHint({ kind: 'savings', plannedEnd: null }, '2027-01')).toBe('CDB liquidez diária');
    expect(goalProductHint({ kind: 'loan_payoff', plannedEnd: '2030-01' }, '2027-01')).toBe('CDB liquidez diária');
  });
});

describe('conta anual no plano', () => {
  it('entra no mês típico como 1/12 do valor e aparece na prévia', () => {
    const draft = clone();
    draft.expenses.push({ name: 'IPVA', mode: 'annual', annualAmount: 240_000, dueMonth: 3 });

    expect(messages(draft)).toEqual([]);
    expect(draftBudget(draft).expenses - draftBudget(EXAMPLE_PLAN).expenses).toBe(20_000);
    // Prévia em janeiro: vence em março, então junta R$ 800 neste mês.
    const preview = previewPlan(draft, '2027-01');
    expect(preview.division.find((line) => line.label === 'IPVA')?.amount).toBe(80_000);
  });

  it('recusa mês de vencimento fora de 1 a 12', () => {
    const draft = clone();
    draft.expenses.push({ name: 'IPVA', mode: 'annual', annualAmount: 240_000, dueMonth: 13 });
    expect(messages(draft)).toContain('Escolha o mês do vencimento.');
  });
});
