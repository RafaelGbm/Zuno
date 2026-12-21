import { redirect } from 'next/navigation';
import { cache } from 'react';
import { requireUser } from './auth';
import { getDb } from './db/client';
import { getOrCreatePlan } from './db/plan-repository';
import type { PlanRow } from './db/schema';

/** Plano do usuário logado (cria um vazio no primeiro acesso). Memorizado por requisição. */
export const getCurrentPlan = cache(async (): Promise<PlanRow> => {
  const user = await requireUser();
  return getOrCreatePlan(getDb(), user.id);
});

/** Plano já configurado. Quem ainda não respondeu as perguntas iniciais vai para /comecar. */
export async function getConfiguredPlan(): Promise<PlanRow> {
  const plan = await getCurrentPlan();
  if (!plan.onboardedAt) redirect('/comecar');
  return plan;
}
