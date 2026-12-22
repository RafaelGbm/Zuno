import { sendNotification, WebPushError } from 'web-push';
import type { DbOrTx } from '../db/client';
import type { PushSubscriptionRow } from '../db/schema';
import { referenceMonthFor } from '../engine/calendar';
import {
  claimDelivery,
  deleteSubscription,
  loadReminderState,
  loadReminderTargets,
  markSubscriptionSent,
  releaseDelivery,
  reminderSettingsOf,
} from './repository';
import { dueReminders, type Reminder } from './schedule';

/*
 * Envio dos lembretes (chamado pela rota do agendador, uma vez por dia). Cada lembrete é
 * reservado antes (um de cada tipo por mês) e só fica marcado se algum aparelho recebeu.
 */

export interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

/** Chaves VAPID do ambiente (null = push não configurado). */
export function vapidFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): VapidConfig | null {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  return { subject, publicKey, privateKey };
}

/** O que vai dentro da notificação (lido pelo service worker). */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export function toPayload(reminder: Reminder): PushPayload {
  return { title: reminder.title, body: reminder.body, url: reminder.url, tag: `${reminder.kind}:${reminder.month}` };
}

export type SendOutcome = 'sent' | 'gone' | 'failed';

/** Envia para um aparelho. Trocável nos testes. */
export type PushSender = (subscription: PushSubscriptionRow, payload: PushPayload, vapid: VapidConfig) => Promise<SendOutcome>;

export const webPushSender: PushSender = async (subscription, payload, vapid) => {
  try {
    await sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      JSON.stringify(payload),
      { vapidDetails: vapid, TTL: 60 * 60 * 12, urgency: 'normal' },
    );
    return 'sent';
  } catch (error) {
    if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return 'gone';
    console.warn('[reminders] Falha ao enviar notificação:', error);
    return 'failed';
  }
};

export interface SendSummary {
  plans: number;
  sent: number;
  removed: number;
  failed: number;
}

export async function sendDueReminders(
  db: DbOrTx,
  options: { today: string; vapid: VapidConfig; sender?: PushSender; now?: () => Date; onlyPlanId?: string },
): Promise<SendSummary> {
  const sender = options.sender ?? webPushSender;
  const now = options.now ?? (() => new Date());
  const summary: SendSummary = { plans: 0, sent: 0, removed: 0, failed: 0 };

  for (const { plan, subscriptions } of await loadReminderTargets(db, options.onlyPlanId)) {
    summary.plans += 1;
    const month = referenceMonthFor(options.today, plan.monthTurnDay);
    const state = await loadReminderState(db, plan.id, month);
    const reminders = dueReminders(options.today, reminderSettingsOf(plan), state);
    const gone = new Set<string>();

    for (const reminder of reminders) {
      if (!(await claimDelivery(db, plan.id, reminder.kind, reminder.month))) continue;
      const payload = toPayload(reminder);
      let delivered = 0;
      for (const subscription of subscriptions) {
        if (gone.has(subscription.id)) continue;
        const outcome = await sender(subscription, payload, options.vapid);
        if (outcome === 'sent') {
          delivered += 1;
          summary.sent += 1;
          await markSubscriptionSent(db, subscription.id, now());
        } else if (outcome === 'gone') {
          summary.removed += 1;
          gone.add(subscription.id);
          await deleteSubscription(db, subscription.id);
        } else {
          summary.failed += 1;
        }
      }
      if (delivered === 0) await releaseDelivery(db, plan.id, reminder.kind, reminder.month);
    }
  }
  return summary;
}
