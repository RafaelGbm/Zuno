'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentPlan } from '../current-plan';
import { getDb } from '../db/client';
import { setTourSeen } from '../db/tour';
import type { ActionResult } from './allocations';

/** Tour concluído ou pulado: não aparece mais (em nenhum aparelho). */
export async function finishTour(): Promise<ActionResult> {
  const plan = await getCurrentPlan();
  await setTourSeen(getDb(), plan.id, new Date());
  revalidatePath('/');
  return { ok: true };
}

/** "Ver o tour de novo" (tela Plano): volta para o painel com o tour aberto. */
export async function restartTour(): Promise<void> {
  const plan = await getCurrentPlan();
  await setTourSeen(getDb(), plan.id, null);
  revalidatePath('/');
  redirect('/');
}
