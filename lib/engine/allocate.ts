import { formatBRL, formatMonthShort, formatPercent } from '../format';
import { annualCycle } from './calendar';
import { currentGoal, isGoalComplete } from './goals';
import type {
  AllocationLine,
  AllocationResult,
  AllocationRule,
  Cents,
  EnginePlan,
  EngineState,
  Goal,
  Income,
  LoanState,
  MonthToDate,
  YearMonth,
} from './types';

function assertValidPlan(plan: EnginePlan): void {
  const goalsRules = plan.rules.filter((rule) => rule.kind === 'goals');
  if (goalsRules.length !== 1 || plan.rules.at(-1)?.kind !== 'goals') {
    throw new Error('O plano precisa de exatamente uma regra "Metas", e ela deve ser a última');
  }
}

/** Meta da reserva: sobe para `targetAfterLoan` quando o financiamento começa (se houver essa meta). */
export function emergencyTarget(plan: EnginePlan, loan: LoanState | null): Cents {
  const loanStarted = loan !== null && loan.status !== 'planned';
  return loanStarted && plan.emergencyFund.targetAfterLoan !== null
    ? plan.emergencyFund.targetAfterLoan
    : plan.emergencyFund.target;
}

/** Valor de um gasto em porcentagem sobre uma entrada, arredondado para o centavo. */
export function percentOf(amount: Cents, percentBp: number): Cents {
  return Math.round((amount * percentBp) / 10_000);
}

/** Mês sem nenhuma entrada ainda: nenhuma cota preenchida e nada juntado para contas anuais. */
export function emptyMonthToDate(month: YearMonth): MonthToDate {
  return { month, byRule: {}, annualSaved: {}, loanInstallment: 0, loanCosts: 0 };
}

export type AnnualExpenseRule = Extract<AllocationRule, { mode: 'annual' }>;

/**
 * Cota do mês de uma conta anual: o que falta juntar no ciclo dividido pelos meses que
 * restam até o vencimento (arredondado para cima, para o valor inteiro estar pronto no
 * mês do vencimento). Quem cadastra a conta no meio do ano junta mais por mês.
 */
export function annualExpenseQuota(rule: AnnualExpenseRule, monthToDate: Pick<MonthToDate, 'month' | 'annualSaved'>): Cents {
  const { monthsLeft } = annualCycle(monthToDate.month, rule.dueMonth);
  const missing = Math.max(0, rule.annualAmount - (monthToDate.annualSaved[rule.id] ?? 0));
  return Math.ceil(missing / monthsLeft);
}

function annualExpenseReason(rule: AnnualExpenseRule, monthToDate: MonthToDate): string {
  const { due, monthsLeft } = annualCycle(monthToDate.month, rule.dueMonth);
  const when = monthsLeft === 1 ? 'vence este mês' : `vence em ${formatMonthShort(due)}`;
  return `Conta anual de ${formatBRL(rule.annualAmount)} (${when}): junta um pouco por mês.`;
}

/** Quanto uma conta anual pede num mês típico (para projeções e resumo do plano). */
export function annualExpenseMonthly(rule: AnnualExpenseRule): Cents {
  return Math.ceil(rule.annualAmount / 12);
}

/**
 * Divide uma entrada de dinheiro segundo o plano.
 *
 * - Gastos em porcentagem (ex.: dízimo) saem de toda entrada, inclusive renda extra.
 * - Salários passam pela cascata de prioridades com cotas mensais (gastos fixos, reserva,
 *   carteira). Cotas já preenchidas por outro salário do mesmo mês não recebem de novo.
 * - O restante (e toda renda extra, depois dos gastos em porcentagem) vai para a meta da
 *   vez. Quando ela é concluída, a sobra passa para a próxima.
 *
 * A soma das linhas é sempre igual ao valor da entrada.
 */
export function allocate(income: Income, plan: EnginePlan, state: EngineState): AllocationResult {
  if (!Number.isInteger(income.amount) || income.amount <= 0) {
    throw new RangeError('O valor da entrada deve ser um número inteiro de centavos maior que zero');
  }
  assertValidPlan(plan);

  const isSalary = income.kind === 'salary';
  const lines: AllocationLine[] = [];
  const notes: string[] = [];
  const goalBalances: Record<string, Cents> = { ...state.goalBalances };
  const loan: LoanState | null = state.loan ? { ...state.loan } : null;
  let pool = income.amount;

  const take = (want: Cents): Cents => {
    const amount = Math.max(0, Math.min(want, pool));
    pool -= amount;
    return amount;
  };

  const fillQuota = (
    rule: Extract<AllocationRule, { amount: Cents }> | AnnualExpenseRule,
    cap: Cents,
    reason: string,
  ) => {
    const used = state.monthToDate.byRule[rule.id] ?? 0;
    const quota = 'amount' in rule ? rule.amount : annualExpenseQuota(rule, state.monthToDate);
    const quotaLeft = Math.max(0, quota - used);
    const want = Math.min(quotaLeft, cap);
    const amount = take(want);
    if (amount > 0) {
      lines.push({ destination: rule.kind, amount, label: rule.label, reason, ruleId: rule.id, goalId: null });
    }
    if (amount < want) {
      notes.push(`Faltou ${formatBRL(want - amount)} para "${rule.label}" este mês.`);
    }
    return { quotaLeft, amount };
  };

  for (const rule of plan.rules) {
    switch (rule.kind) {
      case 'expense': {
        if (rule.mode === 'percent') {
          const want = percentOf(income.amount, rule.percentBp);
          const amount = take(want);
          if (amount > 0) {
            lines.push({
              destination: 'expense',
              amount,
              label: rule.label,
              reason: `${formatPercent(rule.percentBp / 10_000)} de toda entrada.`,
              ruleId: rule.id,
              goalId: null,
            });
          }
          if (amount < want) notes.push(`Faltou ${formatBRL(want - amount)} para "${rule.label}".`);
          break;
        }
        if (!isSalary) break;
        if (rule.mode === 'annual') {
          fillQuota(rule, Number.POSITIVE_INFINITY, annualExpenseReason(rule, state.monthToDate));
          break;
        }
        fillQuota(rule, Number.POSITIVE_INFINITY, 'Gasto fixo do mês.');
        break;
      }

      case 'emergency_fund': {
        if (!isSalary) break;
        const target = emergencyTarget(plan, loan);
        const gap = Math.max(0, target - state.emergencyBalance);
        const progress = target > 0 ? Math.min(1, state.emergencyBalance / target) : 1;
        const { quotaLeft } = fillQuota(
          rule,
          gap,
          `Reserva em ${formatPercent(progress, 0)} da meta de ${formatBRL(target)}. Ela vem primeiro.`,
        );
        if (quotaLeft > gap) {
          notes.push(
            gap === 0
              ? `Reserva completa (${formatBRL(target)}): a parte dela vai para a meta da vez.`
              : `A reserva completa a meta de ${formatBRL(target)} com ${formatBRL(gap)}: o resto vai para a meta da vez.`,
          );
        }
        break;
      }

      case 'portfolio': {
        if (!isSalary) break;
        fillQuota(rule, Number.POSITIVE_INFINITY, 'Aporte mensal da carteira de longo prazo.');
        break;
      }

      case 'goals': {
        distributeToGoals();
        break;
      }
    }
  }

  function distributeToGoals(): void {
    let first = true;
    while (pool > 0) {
      const goal = currentGoal(plan, { goalBalances, loan });
      if (!goal) {
        const amount = take(pool);
        const existing = lines.find((line) => line.destination === 'portfolio');
        if (existing) {
          existing.amount += amount;
        } else {
          lines.push({
            destination: 'portfolio',
            amount,
            label: 'Carteira de longo prazo',
            reason: 'Todas as metas foram concluídas: o restante vai para a carteira.',
            ruleId: null,
            goalId: null,
          });
        }
        notes.push('Todas as metas foram concluídas. Cadastre uma nova meta quando quiser.');
        return;
      }

      if (goal.kind === 'loan_payoff' && loan && loan.goalId === goal.id && loan.status === 'active') {
        payLoan(goal, loan);
      } else {
        saveForGoal(goal, first);
      }
      first = false;
    }
  }

  function saveForGoal(goal: Goal, first: boolean): void {
    const balance = goalBalances[goal.id] ?? 0;
    const missing = goal.target - balance;
    const amount = take(missing);
    const completes = amount === missing;
    goalBalances[goal.id] = balance + amount;

    let reason: string;
    if (completes) {
      reason = `Conclui a meta ${goal.name}. A sobra passa para a próxima.`;
    } else if (!first) {
      reason = 'Sobra da meta anterior, agora na meta da vez.';
    } else if (!isSalary) {
      reason = `Renda extra acelera a meta da vez: faltam ${formatBRL(missing - amount)}.`;
    } else if (goal.kind === 'loan_payoff') {
      reason = 'Guardado para amortizar o financiamento quando ele começar.';
    } else {
      reason = `Meta da vez: faltam ${formatBRL(missing - amount)}.`;
    }

    lines.push({ destination: 'goal', amount, label: goal.name, reason, ruleId: null, goalId: goal.id });
  }

  function payLoan(goal: Goal, activeLoan: LoanState): void {
    if (isSalary) {
      const installment = take(Math.max(0, activeLoan.installment - state.monthToDate.loanInstallment));
      if (installment > 0) {
        lines.push({
          destination: 'loan_installment',
          amount: installment,
          label: 'Parcela do financiamento',
          reason: 'Parcela mensal do financiamento.',
          ruleId: null,
          goalId: goal.id,
        });
      }
      const costs = take(Math.max(0, activeLoan.monthlyCosts - state.monthToDate.loanCosts));
      if (costs > 0) {
        lines.push({
          destination: 'loan_costs',
          amount: costs,
          label: 'Custos do financiado',
          reason: 'Seguro, impostos e manutenção do que foi financiado.',
          ruleId: null,
          goalId: goal.id,
        });
      }
    }

    const amortization = take(activeLoan.balance);
    if (amortization > 0) {
      activeLoan.balance -= amortization;
      lines.push({
        destination: 'loan_amortization',
        amount: amortization,
        label: goal.name,
        reason:
          activeLoan.balance === 0
            ? 'Quita o financiamento!'
            : `Amortização com redução de prazo: corta juros de ${formatPercent(activeLoan.monthlyRate)} a.m.`,
        ruleId: null,
        goalId: goal.id,
      });
    }
    if (activeLoan.balance === 0) activeLoan.status = 'paid';
  }

  const completedGoalIds = plan.goals
    .filter(
      (goal) =>
        !isGoalComplete(goal, state.goalBalances[goal.id] ?? 0, state.loan) &&
        isGoalComplete(goal, goalBalances[goal.id] ?? 0, loan),
    )
    .map((goal) => goal.id);

  return {
    lines,
    currentGoalId: currentGoal(plan, { goalBalances, loan })?.id ?? null,
    completedGoalIds,
    notes,
  };
}

export interface MonthlyBudget {
  /** Gastos fixos + gastos em porcentagem sobre a renda do mês. */
  expenses: Cents;
  emergencyFund: Cents;
  portfolio: Cents;
  /** O que sobra para as metas num mês cheio de salário. */
  goals: Cents;
}

/** Divisão de um mês típico, sem olhar saldos: base para projeções e para o editor de gastos. */
export function monthlyBudget(plan: EnginePlan, monthlyIncome: Cents): MonthlyBudget {
  let expenses = 0;
  let emergencyFund = 0;
  let portfolio = 0;
  for (const rule of plan.rules) {
    switch (rule.kind) {
      case 'expense':
        expenses +=
          rule.mode === 'percent'
            ? percentOf(monthlyIncome, rule.percentBp)
            : rule.mode === 'annual'
              ? annualExpenseMonthly(rule)
              : rule.amount;
        break;
      case 'emergency_fund':
        emergencyFund += rule.amount;
        break;
      case 'portfolio':
        portfolio += rule.amount;
        break;
      case 'goals':
        break;
    }
  }
  return { expenses, emergencyFund, portfolio, goals: monthlyIncome - expenses - emergencyFund - portfolio };
}
