import { monthlyRateFromAnnual } from '../engine/loan';
import type { PlanDraft } from './draft';
import { PORTFOLIO_SUGGESTION } from './suggestions';

/**
 * Plano de exemplo, só para testes (o app não tem plano padrão: quem entra responde as
 * perguntas iniciais). Renda de R$ 5.000 (PJ + estágio), dízimo de 10% como gasto em
 * porcentagem, home studio → entrada do carro → quitação do financiamento.
 */
export const EXAMPLE_PLAN: PlanDraft = {
  incomeSources: [
    { name: 'PJ', amount: 350_000 },
    { name: 'Estágio', amount: 150_000 },
  ],
  expenses: [
    { name: 'Dízimo', mode: 'percent', percentBp: 1_000, tracked: false },
    { name: 'Custos do dia a dia', mode: 'fixed', amount: 15_000, tracked: false },
    { name: 'Lazer', mode: 'fixed', amount: 30_000, tracked: false },
  ],
  emergencyFund: { saved: 0, target: 600_000, targetAfterLoan: 2_000_000, monthly: 35_000 },
  portfolio: {
    mode: 'rebalance',
    monthly: 20_000,
    parts: PORTFOLIO_SUGGESTION.map((part) => ({ ...part, targetBp: 2_500, quantity: 0 })),
  },
  goals: [
    { kind: 'savings', name: 'Home studio', target: 750_000, saved: 0, plannedEnd: '2027-03' },
    { kind: 'savings', name: 'Entrada do carro', target: 5_400_000, saved: 0, plannedEnd: '2028-05' },
    {
      kind: 'loan_payoff',
      name: 'Quitação do carro',
      saved: 0,
      plannedEnd: null,
      loan: {
        status: 'planned',
        principal: 3_600_000,
        monthlyRate: Number(monthlyRateFromAnnual(0.264).toFixed(6)),
        installments: 48,
        installment: 117_000,
        monthlyCosts: 120_000,
        startMonth: '2028-06',
      },
    },
  ],
  settings: { monthTurnDay: 25, goalMonthlyYield: 0.0085, payday: null },
};
