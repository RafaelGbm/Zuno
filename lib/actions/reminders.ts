'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentPlan } from '../current-plan';
import { getDb } from '../db/client';
import { removePushSubscription, savePushSubscription, saveReminderSettings } from '../reminders/repository';
import type { ActionResult } from './allocations';

/* Lembretes: inscrição do aparelho e preferências. */

const subscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/, error: 'Endereço de notificação inválido.' }).max(2_000),
  keys: z.object({ p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(500) }),
});

/** Guarda a inscrição de push deste aparelho (o objeto que o navegador devolve). */
export async function subscribePush(input: unknown, userAgent: string | null): Promise<ActionResult> {
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Não consegui ativar as notificações neste aparelho.' };
  const plan = await getCurrentPlan();
  await savePushSubscription(getDb(), plan.id, {
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    userAgent: userAgent?.slice(0, 300) ?? null,
  });
  revalidatePath('/plano');
  return { ok: true };
}

export async function unsubscribePush(endpoint: unknown): Promise<ActionResult> {
  const parsed = z.url().safeParse(endpoint);
  if (!parsed.success) return { ok: false, error: 'Endereço de notificação inválido.' };
  const plan = await getCurrentPlan();
  await removePushSubscription(getDb(), plan.id, parsed.data);
  revalidatePath('/plano');
  return { ok: true };
}

const settingsSchema = z.object({ remindPayday: z.boolean(), remindClose: z.boolean() });

export async function updateReminderSettings(input: unknown): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Preferências inválidas.' };
  const plan = await getCurrentPlan();
  await saveReminderSettings(getDb(), plan.id, parsed.data);
  revalidatePath('/plano');
  return { ok: true };
}
