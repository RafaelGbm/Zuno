import { describe, expect, it } from 'vitest';
import type { PlanDraft } from './draft';
import { EXAMPLE_PLAN } from './example-plan';
import { NO_WHAT_IF, simulatePlan } from './simulate';

const FROM = '2027-01';
const clone = (): PlanDraft => structuredClone(EXAMPLE_PLAN);

describe('simulatePlan', () => {
  it('sem mudança, antes e depois são iguais', () => {
    const result = simulatePlan(clone(), FROM, NO_WHAT_IF);
    expect(result.after.timeline).toEqual(result.before.timeline);
    expect(result.raiseToGoals).toBe(0);
    for (const goal of result.goals) expect(goal.monthsSooner).toBe(0);
  });

  it('aumento por mês: os gastos em % levam a parte deles e o resto vai para as metas', () => {
    const result = simulatePlan(clone(), FROM, { monthlyRaise: 100_000, extraIncome: 0 });
    // Dízimo de 10% sobre o aumento.
    expect(result.raiseToGoals).toBe(90_000);
    expect(result.after.budget.income).toBe(result.before.budget.income + 100_000);
    expect(result.goals.every((goal) => (goal.monthsSooner ?? 0) >= 0)).toBe(true);
    expect(result.goals.some((goal) => (goal.monthsSooner ?? 0) > 0)).toBe(true);
  });

  it('renda extra: gastos em % primeiro, o resto adianta a meta da vez', () => {
    const result = simulatePlan(clone(), FROM, { monthlyRaise: 0, extraIncome: 800_000 });
    expect(result.extraToExpenses).toBe(80_000);
    expect(result.extraToPortfolio).toBe(0);
    const studio = result.goals[0];
    expect(studio?.name).toBe('Home studio');
    expect(studio?.monthsSooner).toBeGreaterThan(0);
  });

  it('a sobra de uma meta concluída passa para a próxima, e sem metas vai para a carteira', () => {
    const draft = clone();
    draft.goals = [
      { kind: 'savings', name: 'Curso', target: 100_000, saved: 0, plannedEnd: null },
      { kind: 'savings', name: 'Viagem', target: 50_000, saved: 0, plannedEnd: null },
    ];
    const result = simulatePlan(draft, FROM, { monthlyRaise: 0, extraIncome: 200_000 });
    expect(result.extraToExpenses).toBe(20_000);
    expect(result.goals.map((goal) => goal.statusAfter)).toEqual(['done', 'done']);
    expect(result.extraToPortfolio).toBe(30_000);
  });

  it('financiamento ativo: a renda extra amortiza o saldo e adianta a quitação', () => {
    const draft = clone();
    const loanGoal = draft.goals[2];
    if (loanGoal?.kind !== 'loan_payoff') throw new Error('o exemplo deveria ter a quitação');
    draft.goals = [{ ...loanGoal, loan: { ...loanGoal.loan, status: 'active', balance: 3_000_000 } }];
    const result = simulatePlan(draft, FROM, { monthlyRaise: 0, extraIncome: 1_000_000 });
    const payoff = result.goals[0];
    expect(payoff?.before).not.toBeNull();
    expect(payoff?.monthsSooner).toBeGreaterThan(0);
  });

  it('não altera o rascunho recebido', () => {
    const draft = clone();
    const snapshot = structuredClone(draft);
    simulatePlan(draft, FROM, { monthlyRaise: 50_000, extraIncome: 300_000 });
    expect(draft).toEqual(snapshot);
  });
});
