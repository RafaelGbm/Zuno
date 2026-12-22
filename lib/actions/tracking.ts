'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentPlan } from '../current-plan';
import { getDb } from '../db/client';
import { recordBalanceReports, saveExpenseActual, TrackingError } from '../db/tracking';
import type { ActionResult } from './allocations';

/*
 * Acompanhamento: saldos de verdade e gasto real do mês. Os valores chegam em centavos
 * (o formulário converte o texto digitado) e são validados de novo aqui.
 */

const cents = z.number().int('Valor inválido.').min(0, 'O valor não pode ser negativo.').max(1e15, 'Valor alto demais.');

const balanceReportSchema = z.discriminatedUnion('target', [
  z.object({ target: z.literal('emergency_fund'), amount: cents }),
  z.object({ target: z.literal('goal'), goalId: z.uuid(), amount: cents }),
  z.object({
    target: z.literal('portfolio'),
    slot: z.enum(['cash', 'reits', 'equities', 'international']),
    quantity: z.number().min(0, 'A quantidade não pode ser negativa.').max(1e9).finite(),
  }),
]);

const reportsSchema = z.array(balanceReportSchema).min(1, 'Informe pelo menos um saldo.').max(30);

function revalidateTracking() {
  revalidatePath('/');
  revalidatePath('/historico');
  revalidatePath('/plano');
}

/** Saldos de verdade (reserva, metas, cotas da carteira), todos com a hora de agora. */
export async function reportBalances(input: unknown): Promise<ActionResult> {
  const parsed = reportsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Saldos inválidos.' };
  const plan = await getCurrentPlan();
  try {
    await recordBalanceReports(getDb(), plan.id, parsed.data, new Date());
  } catch (error) {
    if (error instanceof TrackingError) return { ok: false, error: error.message };
    throw error;
  }
  revalidateTracking();
  return { ok: true };
}

const spendingSchema = z.object({
  ruleId: z.uuid(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês inválido.'),
  /** null = apagar o valor informado. */
  amount: cents.nullable(),
});

/** Total gasto no mês num gasto acompanhado. */
export async function saveSpending(input: unknown): Promise<ActionResult> {
  const parsed = spendingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Valor inválido.' };
  const plan = await getCurrentPlan();
  try {
    await saveExpenseActual(getDb(), plan.id, parsed.data);
  } catch (error) {
    if (error instanceof TrackingError) return { ok: false, error: error.message };
    throw error;
  }
  revalidateTracking();
  return { ok: true };
}
