import { describe, expect, it } from 'vitest';
import { EXAMPLE_PLAN } from './example-plan';
import {
  bpToInput,
  parseDecimal,
  parseMonthlyRate,
  parsePercentBp,
  parsePlanForm,
  parsePlanSection,
  parseSectionInPlan,
  startingPlanForm,
  toPlanForm,
} from './form';

describe('conversões de texto', () => {
  it('lê decimais no formato brasileiro', () => {
    expect(parseDecimal('0,05')).toBe(0.05);
    expect(parseDecimal('1.234,5')).toBe(1234.5);
    expect(parseDecimal('2.5')).toBe(2.5);
    expect(parseDecimal('')).toBeUndefined();
    expect(parseDecimal('abc')).toBeUndefined();
  });

  it('porcentagem em basis points', () => {
    expect(parsePercentBp('10')).toBe(1_000);
    expect(parsePercentBp('2,5%')).toBe(250);
    expect(bpToInput(1_000)).toBe('10');
    expect(bpToInput(250)).toBe('2,5');
  });

  it('taxa ao mês ou ao ano vira fração mensal', () => {
    expect(parseMonthlyRate('1,97', 'month')).toBe(0.0197);
    expect(parseMonthlyRate('26,4', 'year')).toBeCloseTo(0.019715, 6);
    expect(parseMonthlyRate('', 'month')).toBeUndefined();
  });
});

describe('formulário do plano', () => {
  it('ida e volta: o plano de exemplo sai igual', () => {
    const result = parsePlanForm(toPlanForm(EXAMPLE_PLAN));
    expect(result).toEqual({ ok: true, value: EXAMPLE_PLAN });
  });

  it('campos opcionais vazios valem zero', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    form.emergencyFund = { saved: '', target: '', targetAfterLoan: '', monthly: '' };
    const result = parsePlanSection('emergencyFund', form.emergencyFund);
    expect(result).toEqual({ ok: true, value: { saved: 0, target: 0, targetAfterLoan: null, monthly: 0 } });
  });

  it('erro de campo vem com o caminho completo', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    const living = form.expenses[1];
    if (living) living.amount = '';
    const result = parsePlanSection('expenses', form.expenses);
    expect(result.ok).toBe(false);
    expect(result.ok ? {} : result.errors).toEqual({ 'expenses.1.amount': 'Informe um valor.' });
  });

  it('trocar de valor fixo para porcentagem usa o campo de porcentagem', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    const leisure = form.expenses[2];
    if (leisure) Object.assign(leisure, { mode: 'percent', percent: '5' });
    const result = parsePlanSection('expenses', form.expenses);
    expect(result.ok && result.value[2]).toEqual({ name: 'Lazer', mode: 'percent', percentBp: 500, tracked: false });
  });

  it('regra entre seções aparece como erro geral', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    form.portfolio.monthly = '9.000,00';
    const result = parsePlanForm(form);
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.errors['']?.replace(/\s/g, ' ')).toBe(
      'Gastos, reserva e carteira passam da renda em R$ 5.300 por mês.',
    );
  });

  it('financiamento já começado exige o saldo de hoje', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    const loanGoal = form.goals[2];
    if (loanGoal) loanGoal.loan.status = 'active';
    const result = parsePlanSection('goals', form.goals);
    expect(result.ok ? {} : result.errors).toEqual({ 'goals.2.loan.balance': 'Informe um valor.' });
  });
});

describe('perguntas iniciais', () => {
  it('o formulário em branco só pede a renda', () => {
    const form = startingPlanForm();
    expect(form.incomeSources).toHaveLength(1);
    expect(form.expenses).toEqual([]);
    expect(form.goals).toEqual([]);
    expect(form.portfolio.parts.map((part) => part.percent)).toEqual(['25', '25', '25', '25']);

    const empty = parsePlanForm(form);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(Object.keys(empty.errors).every((key) => key.startsWith('incomeSources.0.'))).toBe(true);

    form.incomeSources[0] = { key: 'r', name: 'Salário', amount: '3.000,00' };
    const filled = parsePlanForm(form);
    expect(filled.ok).toBe(true);
    if (filled.ok) {
      expect(filled.value.settings).toEqual({ monthTurnDay: 25, goalMonthlyYield: 0.0085, payday: null });
      expect(filled.value.emergencyFund).toEqual({ saved: 0, target: 0, targetAfterLoan: null, monthly: 0 });
    }
  });
});

describe('editar uma seção do plano', () => {
  it('seção válida passa', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    form.expenses[1] = { ...form.expenses[1]!, amount: '200,00' };
    const result = parseSectionInPlan('expenses', form.expenses, EXAMPLE_PLAN);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value[1]).toMatchObject({ mode: 'fixed', amount: 20_000 });
  });

  it('pega a regra entre seções (passa da renda) como erro geral', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    const result = parseSectionInPlan('emergencyFund', { ...form.emergencyFund, monthly: '9.000,00' }, EXAMPLE_PLAN);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors['']).toMatch(/passam da renda/);
  });

  it('erro de campo da própria seção fica no campo', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    const goals = form.goals.map((goal, index) => (index === 0 ? { ...goal, target: '' } : goal));
    const result = parseSectionInPlan('goals', goals, EXAMPLE_PLAN);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toEqual(['goals.0.target']);
  });
});

describe('conta anual no formulário', () => {
  it('ida e volta de um gasto anual', () => {
    const draft = structuredClone(EXAMPLE_PLAN);
    draft.expenses.push({ name: 'IPVA', mode: 'annual', annualAmount: 240_000, dueMonth: 3 });
    const form = toPlanForm(draft);

    expect(form.expenses.at(-1)).toMatchObject({ mode: 'annual', annualAmount: '2.400,00', dueMonth: '3' });
    const result = parsePlanForm(form);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.expenses.at(-1)).toEqual({ name: 'IPVA', mode: 'annual', annualAmount: 240_000, dueMonth: 3 });
  });

  it('sem valor ou sem mês, o erro fica no campo', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    const expenses = [
      ...form.expenses,
      { key: 'novo', name: 'Seguro', mode: 'annual' as const, amount: '', percent: '', annualAmount: '', dueMonth: '', tracked: false },
    ];
    const result = parseSectionInPlan('expenses', expenses, EXAMPLE_PLAN);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(['expenses.3.annualAmount', 'expenses.3.dueMonth']);
  });
});

describe('acompanhamento no formulário', () => {
  it('gasto acompanhado vai para o rascunho; conta anual nunca é acompanhada', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    const leisure = form.expenses[2];
    if (leisure) leisure.tracked = true;
    form.expenses.push({ key: 'ipva', name: 'IPVA', mode: 'annual', amount: '', percent: '', annualAmount: '2.400,00', dueMonth: '3', tracked: true });
    const result = parsePlanSection('expenses', form.expenses);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value[2]).toMatchObject({ name: 'Lazer', tracked: true });
      expect(result.value[3]).not.toHaveProperty('tracked');
      expect(toPlanForm({ ...EXAMPLE_PLAN, expenses: result.value }).expenses[3]?.tracked).toBe(false);
    }
  });

  it('dia do salário: vazio vira null e precisa ser de 1 a 31', () => {
    const form = toPlanForm(EXAMPLE_PLAN);
    expect(form.settings.payday).toBe('');
    form.settings.payday = '30';
    const ok = parsePlanSection('settings', form.settings);
    expect(ok.ok && ok.value.payday).toBe(30);

    form.settings.payday = '40';
    const bad = parsePlanSection('settings', form.settings);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors['settings.payday']).toBe('Use um dia de 1 a 31.');
  });
});
