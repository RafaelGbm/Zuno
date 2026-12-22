import { and, count, eq, inArray, isNull } from 'drizzle-orm';
import type { DbOrTx } from '../db/client';
import { yearMonthToDate } from '../db/mappers';
import {
  allocationRules,
  allocations,
  incomes,
  plans,
  type PlanRow,
  pushSubscriptions,
  type PushSubscriptionRow,
  reminderDeliveries,
} from '../db/schema';
import type { YearMonth } from '../engine/types';
import type { ReminderKind, ReminderSettings, ReminderState } from './schedule';

/*
 * Lembretes por notificação (Fase 3): aparelhos inscritos, preferências e o registro do
 * que já foi enviado.
 */

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

/** Inscreve o aparelho (o mesmo endpoint troca de chaves ou de plano sem duplicar). */
export async function savePushSubscription(db: DbOrTx, planId: string, input: PushSubscriptionInput): Promise<void> {
  await db
    .insert(pushSubscriptions)
    .values({ planId, ...input })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { planId, p256dh: input.p256dh, auth: input.auth, userAgent: input.userAgent },
    });
}

export async function removePushSubscription(db: DbOrTx, planId: string, endpoint: string): Promise<void> {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.planId, planId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function countPushSubscriptions(db: DbOrTx, planId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(pushSubscriptions).where(eq(pushSubscriptions.planId, planId));
  return row?.total ?? 0;
}

export async function saveReminderSettings(
  db: DbOrTx,
  planId: string,
  settings: { remindPayday: boolean; remindClose: boolean },
): Promise<void> {
  await db.update(plans).set(settings).where(eq(plans.id, planId));
}

export function reminderSettingsOf(plan: PlanRow): ReminderSettings {
  return {
    payday: plan.payday,
    monthTurnDay: plan.monthTurnDay,
    paydayEnabled: plan.remindPayday,
    closeEnabled: plan.remindClose,
  };
}

/** Planos com pelo menos um aparelho inscrito, com os aparelhos (`onlyPlanId` restringe a um plano). */
export async function loadReminderTargets(
  db: DbOrTx,
  onlyPlanId?: string,
): Promise<Array<{ plan: PlanRow; subscriptions: PushSubscriptionRow[] }>> {
  const subscriptions = await db
    .select()
    .from(pushSubscriptions)
    .where(onlyPlanId ? eq(pushSubscriptions.planId, onlyPlanId) : undefined);
  const planIds = [...new Set(subscriptions.map((row) => row.planId))];
  if (planIds.length === 0) return [];
  const planRows = await db.select().from(plans).where(inArray(plans.id, planIds));
  return planRows.map((plan) => ({ plan, subscriptions: subscriptions.filter((row) => row.planId === plan.id) }));
}

/** O que os lembretes precisam saber do mês de referência de hoje. */
export async function loadReminderState(db: DbOrTx, planId: string, month: YearMonth): Promise<ReminderState> {
  const monthDate = yearMonthToDate(month);
  const [salary, pending, tracked] = await Promise.all([
    db
      .select({ total: count() })
      .from(incomes)
      .where(and(eq(incomes.planId, planId), eq(incomes.referenceMonth, monthDate), eq(incomes.kind, 'salary'))),
    db
      .select({ total: count() })
      .from(allocations)
      .innerJoin(incomes, eq(incomes.id, allocations.incomeId))
      .where(and(eq(allocations.planId, planId), eq(allocations.status, 'pending'), eq(incomes.referenceMonth, monthDate))),
    db
      .select({ label: allocationRules.label })
      .from(allocationRules)
      .where(and(eq(allocationRules.planId, planId), eq(allocationRules.tracked, true), isNull(allocationRules.archivedAt)))
      .orderBy(allocationRules.priority),
  ]);
  return {
    salaryReceived: (salary[0]?.total ?? 0) > 0,
    pendingCount: pending[0]?.total ?? 0,
    trackedLabels: tracked.map((row) => row.label),
  };
}

/**
 * Reserva o envio de um lembrete (um de cada tipo por mês). Devolve false se ele já foi
 * enviado, para o agendador rodar duas vezes sem repetir a notificação.
 */
export async function claimDelivery(db: DbOrTx, planId: string, kind: ReminderKind, month: YearMonth): Promise<boolean> {
  const inserted = await db
    .insert(reminderDeliveries)
    .values({ planId, kind, referenceMonth: yearMonthToDate(month) })
    .onConflictDoNothing()
    .returning({ id: reminderDeliveries.id });
  return inserted.length > 0;
}

/** Desfaz a reserva (nenhum aparelho recebeu): a próxima rodada tenta de novo. */
export async function releaseDelivery(db: DbOrTx, planId: string, kind: ReminderKind, month: YearMonth): Promise<void> {
  await db
    .delete(reminderDeliveries)
    .where(
      and(
        eq(reminderDeliveries.planId, planId),
        eq(reminderDeliveries.kind, kind),
        eq(reminderDeliveries.referenceMonth, yearMonthToDate(month)),
      ),
    );
}

export async function markSubscriptionSent(db: DbOrTx, id: string, at: Date): Promise<void> {
  await db.update(pushSubscriptions).set({ lastSentAt: at }).where(eq(pushSubscriptions.id, id));
}

/** Aparelho que saiu (o serviço de push respondeu 404 ou 410). */
export async function deleteSubscription(db: DbOrTx, id: string): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
}
