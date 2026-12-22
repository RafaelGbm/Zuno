import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { isGoalComplete } from '../engine/goals';
import { formatBRL } from '../format';
import { type GoalDraft, type PlanDraft, planDraftSchema } from '../plan/draft';
import { DEFAULT_GOAL_MONTHLY_YIELD, goalProductHint } from '../plan/suggestions';
import type { Db, DbOrTx, Tx } from './client';
import { loadLedger } from './ledger';
import {
  dateToYearMonth,
  goalBalances,
  type Ledger,
  type PlanBundle,
  toEnginePlan,
  toLoanState,
  yearMonthToDate,
} from './mappers';
import {
  allocationRules,
  goals,
  incomeSources,
  loans,
  plans,
  portfolioPositions,
  type AllocationRuleRow,
  type PlanRow,
} from './schema';

/** Prioridades na cascata: gastos primeiro, depois reserva, carteira e metas. */
export const PRIORITY = {
  firstExpense: 100,
  expenseStep: 10,
  emergencyFund: 800,
  portfolio: 900,
  goals: 1000,
} as const;

const SYSTEM_RULES = [
  { kind: 'emergency_fund', label: 'Reserva de emergência', priority: PRIORITY.emergencyFund },
  { kind: 'portfolio', label: 'Carteira de longo prazo', priority: PRIORITY.portfolio },
  { kind: 'goals', label: 'Metas', priority: PRIORITY.goals },
] as const;

export async function findPlanByUser(db: DbOrTx, userId: string): Promise<PlanRow | null> {
  const [plan] = await db.select().from(plans).where(eq(plans.userId, userId)).limit(1);
  return plan ?? null;
}

/**
 * Cria um plano vazio (ainda não configurado) para o usuário. Não existe plano padrão:
 * quem entra pela primeira vez responde as perguntas iniciais. Idempotente.
 */
export async function createEmptyPlan(db: DbOrTx, userId: string): Promise<PlanRow> {
  const [created] = await db
    .insert(plans)
    .values({ userId, goalMonthlyYield: DEFAULT_GOAL_MONTHLY_YIELD })
    .onConflictDoNothing({ target: plans.userId })
    .returning();
  if (created) return created;
  const existing = await findPlanByUser(db, userId);
  if (!existing) throw new Error('Não foi possível criar nem encontrar o plano');
  return existing;
}

export async function getOrCreatePlan(db: DbOrTx, userId: string): Promise<PlanRow> {
  return (await findPlanByUser(db, userId)) ?? createEmptyPlan(db, userId);
}

/** Rendas ativas do plano, em ordem (para o "Recebi"). */
export async function listIncomeSources(db: DbOrTx, planId: string) {
  return db
    .select({ id: incomeSources.id, name: incomeSources.name, amount: incomeSources.amount })
    .from(incomeSources)
    .where(and(eq(incomeSources.planId, planId), isNull(incomeSources.archivedAt)))
    .orderBy(asc(incomeSources.position), asc(incomeSources.createdAt));
}

export async function loadPlanBundle(db: DbOrTx, plan: PlanRow): Promise<PlanBundle> {
  const [sources, rules, goalRows, loanRows, positions] = await Promise.all([
    db
      .select()
      .from(incomeSources)
      .where(and(eq(incomeSources.planId, plan.id), isNull(incomeSources.archivedAt)))
      .orderBy(asc(incomeSources.position), asc(incomeSources.createdAt)),
    db
      .select()
      .from(allocationRules)
      .where(and(eq(allocationRules.planId, plan.id), isNull(allocationRules.archivedAt)))
      .orderBy(asc(allocationRules.priority), asc(allocationRules.createdAt)),
    db
      .select()
      .from(goals)
      .where(and(eq(goals.planId, plan.id), isNull(goals.archivedAt)))
      .orderBy(asc(goals.position), asc(goals.createdAt)),
    db.select().from(loans).where(eq(loans.planId, plan.id)).limit(1),
    db.select().from(portfolioPositions).where(eq(portfolioPositions.planId, plan.id)),
  ]);
  return { plan, incomeSources: sources, rules, goals: goalRows, loan: loanRows[0] ?? null, positions };
}

/** Erro de regra ao salvar (mensagem para mostrar à pessoa). Desfaz a transação. */
class PlanSaveError extends Error {}

export type SavePlanResult = { ok: true } | { ok: false; error: string };

const STALE_LIST = 'O plano mudou em outra aba. Recarregue a página e tente de novo.';

function assertKnownIds(draftIds: Array<string | undefined>, currentIds: Set<string>): void {
  if (draftIds.some((id) => id !== undefined && !currentIds.has(id))) throw new PlanSaveError(STALE_LIST);
}

/**
 * Grava o plano inteiro a partir de um rascunho, numa transação: rendas, gastos, reserva,
 * carteira, metas e financiamento. Itens que saíram da lista são arquivados (o histórico
 * continua com os nomes da época). Na primeira vez, marca o plano como configurado.
 *
 * É o caminho único de escrita do plano: perguntas iniciais, tela Plano e o futuro
 * assistente de IA passam por aqui. O rascunho é validado de novo aqui dentro.
 */
export async function savePlanDraft(db: Db, planId: string, input: PlanDraft, today: string): Promise<SavePlanResult> {
  const parsed = planDraftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Plano inválido.' };
  const draft = parsed.data;
  const currentMonth = dateToYearMonth(today);

  try {
    await db.transaction(async (tx) => {
      // Trava o plano: duas gravações (ou uma entrada) ao mesmo tempo não se atropelam.
      const [plan] = await tx.select().from(plans).where(eq(plans.id, planId)).for('update');
      if (!plan) throw new Error('Plano não encontrado');
      const [bundle, ledger] = await Promise.all([loadPlanBundle(tx, plan), loadLedger(tx, plan.id)]);
      const now = new Date();

      await saveIncomeSources(tx, bundle, draft, now);
      await saveRules(tx, bundle, draft, now);
      const goalIds = await saveGoals(tx, bundle, ledger, draft, currentMonth, now);
      await saveLoan(tx, bundle, ledger, draft, goalIds);
      await savePortfolio(tx, plan.id, draft);

      await tx
        .update(plans)
        .set({
          monthTurnDay: draft.settings.monthTurnDay,
          goalMonthlyYield: draft.settings.goalMonthlyYield,
          payday: draft.settings.payday ?? null,
          emergencyTarget: draft.emergencyFund.target,
          emergencyTargetAfterLoan: draft.emergencyFund.targetAfterLoan,
          emergencyInitialBalance: draft.emergencyFund.saved,
          portfolioMode: draft.portfolio.mode,
          onboardedAt: plan.onboardedAt ?? now,
        })
        .where(eq(plans.id, plan.id));
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof PlanSaveError) return { ok: false, error: error.message };
    throw error;
  }
}

async function saveIncomeSources(tx: Tx, bundle: PlanBundle, draft: PlanDraft, now: Date): Promise<void> {
  const current = new Set(bundle.incomeSources.map((source) => source.id));
  assertKnownIds(draft.incomeSources.map((source) => source.id), current);

  const kept = new Set<string>();
  for (const [position, source] of draft.incomeSources.entries()) {
    const values = { name: source.name, amount: source.amount, position };
    if (source.id) {
      kept.add(source.id);
      await tx.update(incomeSources).set(values).where(eq(incomeSources.id, source.id));
    } else {
      await tx.insert(incomeSources).values({ planId: bundle.plan.id, ...values });
    }
  }
  const removed = [...current].filter((id) => !kept.has(id));
  if (removed.length > 0) {
    await tx.update(incomeSources).set({ archivedAt: now }).where(inArray(incomeSources.id, removed));
  }
}

async function saveRules(tx: Tx, bundle: PlanBundle, draft: PlanDraft, now: Date): Promise<void> {
  const currentExpenses = bundle.rules.filter((rule) => rule.kind === 'expense');
  const current = new Set(currentExpenses.map((rule) => rule.id));
  assertKnownIds(draft.expenses.map((expense) => expense.id), current);

  const kept = new Set<string>();
  for (const [index, expense] of draft.expenses.entries()) {
    const values = {
      label: expense.name,
      priority: PRIORITY.firstExpense + PRIORITY.expenseStep * index,
      amount: expense.mode === 'fixed' ? expense.amount : expense.mode === 'annual' ? expense.annualAmount : null,
      percentBp: expense.mode === 'percent' ? expense.percentBp : null,
      dueMonth: expense.mode === 'annual' ? expense.dueMonth : null,
      tracked: expense.mode !== 'annual' && (expense.tracked ?? false),
    };
    if (expense.id) {
      kept.add(expense.id);
      await tx.update(allocationRules).set(values).where(eq(allocationRules.id, expense.id));
    } else {
      await tx.insert(allocationRules).values({ planId: bundle.plan.id, kind: 'expense', ...values });
    }
  }
  const removed = [...current].filter((id) => !kept.has(id));
  if (removed.length > 0) {
    await tx.update(allocationRules).set({ archivedAt: now }).where(inArray(allocationRules.id, removed));
  }

  // Reserva, carteira e metas: uma regra de cada, criada na primeira gravação.
  const amounts: Record<(typeof SYSTEM_RULES)[number]['kind'], number | null> = {
    emergency_fund: draft.emergencyFund.monthly,
    portfolio: draft.portfolio.monthly,
    goals: null,
  };
  for (const rule of SYSTEM_RULES) {
    const existing: AllocationRuleRow | undefined = bundle.rules.find((row) => row.kind === rule.kind);
    if (existing) {
      await tx.update(allocationRules).set({ amount: amounts[rule.kind] }).where(eq(allocationRules.id, existing.id));
    } else {
      await tx.insert(allocationRules).values({ planId: bundle.plan.id, ...rule, amount: amounts[rule.kind] });
    }
  }
}

/** Dinheiro que o app já moveu para a meta (ou para o financiamento dela). */
function appMoneyIn(goalId: string, bundle: PlanBundle, ledger: Ledger): number {
  const isLoanGoal = bundle.loan?.goalId === goalId;
  return (ledger.committed.goals[goalId] ?? 0) + (isLoanGoal ? ledger.committed.loanAmortized : 0);
}

/** Grava as metas e devolve o id de cada uma, na ordem do rascunho. */
async function saveGoals(
  tx: Tx,
  bundle: PlanBundle,
  ledger: Ledger,
  draft: PlanDraft,
  currentMonth: string,
  now: Date,
): Promise<string[]> {
  const currentById = new Map(bundle.goals.map((goal) => [goal.id, goal]));
  assertKnownIds(draft.goals.map((goal) => goal.id), new Set(currentById.keys()));

  const enginePlan = toEnginePlan(bundle);
  const balances = goalBalances(bundle, ledger.committed);
  const loanState = toLoanState(bundle.loan, ledger.committed);

  const ids: string[] = [];
  for (const [position, goal] of draft.goals.entries()) {
    const values = goalValues(goal, position, currentMonth);
    if (goal.id) {
      const existing = currentById.get(goal.id);
      if (existing && existing.kind !== goal.kind && appMoneyIn(goal.id, bundle, ledger) > 0) {
        throw new PlanSaveError(`A meta "${existing.name}" já tem dinheiro guardado pelo app: não dá para mudar o tipo dela.`);
      }
      await tx.update(goals).set(values).where(eq(goals.id, goal.id));
      ids.push(goal.id);
    } else {
      const [created] = await tx.insert(goals).values({ planId: bundle.plan.id, ...values }).returning({ id: goals.id });
      if (!created) throw new Error('Falha ao criar a meta');
      ids.push(created.id);
    }
  }

  // Metas que saíram da lista: arquiva, a não ser que tenham dinheiro do app e não estejam concluídas.
  const removed = bundle.goals.filter((goal) => !ids.includes(goal.id));
  for (const goal of removed) {
    const engineGoal = enginePlan.goals.find((item) => item.id === goal.id);
    const complete = engineGoal ? isGoalComplete(engineGoal, balances[goal.id] ?? 0, loanState) : true;
    const money = appMoneyIn(goal.id, bundle, ledger);
    if (money > 0 && !complete) {
      throw new PlanSaveError(
        `A meta "${goal.name}" tem ${formatBRL(money)} guardados pelo app e ainda não foi concluída. ` +
          'Para tirá-la da lista, baixe o valor dela até o que já juntou.',
      );
    }
  }
  if (removed.length > 0) {
    await tx
      .update(goals)
      .set({ archivedAt: now })
      .where(inArray(goals.id, removed.map((goal) => goal.id)));
  }
  return ids;
}

function goalValues(goal: GoalDraft, position: number, currentMonth: string) {
  return {
    position,
    kind: goal.kind,
    name: goal.name,
    // A meta de quitação guarda o valor financiado enquanto o financiamento não começa.
    target: goal.kind === 'savings' ? goal.target : goal.loan.principal,
    initialBalance: goal.saved,
    plannedEnd: goal.plannedEnd ? yearMonthToDate(goal.plannedEnd) : null,
    productHint: goalProductHint(goal, currentMonth),
  };
}

async function saveLoan(tx: Tx, bundle: PlanBundle, ledger: Ledger, draft: PlanDraft, goalIds: string[]): Promise<void> {
  const index = draft.goals.findIndex((goal) => goal.kind === 'loan_payoff');
  const goal = draft.goals[index];
  const goalId = goalIds[index];

  if (!goal || goal.kind !== 'loan_payoff' || !goalId) {
    if (bundle.loan) await tx.delete(loans).where(eq(loans.id, bundle.loan.id));
    return;
  }

  const { loan } = goal;
  const values = {
    goalId,
    principal: loan.principal,
    monthlyRate: loan.monthlyRate,
    installments: loan.installments,
    installment: loan.installment,
    monthlyCosts: loan.monthlyCosts,
    startMonth: loan.startMonth ? yearMonthToDate(loan.startMonth) : null,
    status: loan.status,
    // O saldo derivado é `balance − amortizações do app`. Somando as já feitas, o saldo de
    // hoje fica exatamente o que a pessoa digitou (pendentes continuam descontando).
    balance: loan.status === 'active' ? loan.balance + ledger.done.loanAmortized : loan.principal,
  };
  await tx
    .insert(loans)
    .values({ planId: bundle.plan.id, ...values })
    .onConflictDoUpdate({ target: loans.planId, set: values });
}

async function savePortfolio(tx: Tx, planId: string, draft: PlanDraft): Promise<void> {
  for (const part of draft.portfolio.parts) {
    const values = {
      label: part.label,
      ticker: part.ticker,
      targetBp: part.targetBp,
      initialQuantity: part.quantity,
      unitPrice: part.unitPrice,
      minFraction: part.minFraction,
      unitLabel: part.unitLabel,
    };
    await tx
      .insert(portfolioPositions)
      .values({ planId, slot: part.slot, ...values })
      .onConflictDoUpdate({ target: [portfolioPositions.planId, portfolioPositions.slot], set: values });
  }
}
