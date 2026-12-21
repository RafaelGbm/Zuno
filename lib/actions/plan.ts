'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getConfiguredPlan, getCurrentPlan } from '../current-plan';
import { todayIso } from '../dates';
import { getDb } from '../db/client';
import { loadLedger } from '../db/ledger';
import { toPlanDraft } from '../db/mappers';
import { loadPlanBundle, savePlanDraft } from '../db/plan-repository';
import { PLAN_SECTIONS, type PlanDraft, planDraftSchema, type PlanSection, planSectionSchemas } from '../plan/draft';

export type PlanActionResult = { ok: true } | { ok: false; error: string };

const UNEXPECTED = 'Não consegui salvar o plano. Tente de novo em instantes.';

/**
 * Fim das perguntas iniciais: grava o plano inteiro e abre o painel.
 * Quem já configurou o plano vai direto para o painel (evita gravar duas vezes).
 */
export async function completeOnboarding(input: unknown): Promise<PlanActionResult> {
  const parsed = planDraftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Confira as respostas.' };

  const plan = await getCurrentPlan();
  if (!plan.onboardedAt) {
    try {
      const result = await savePlanDraft(getDb(), plan.id, parsed.data, todayIso());
      if (!result.ok) return result;
    } catch (error) {
      console.error('[completeOnboarding]', error);
      return { ok: false, error: UNEXPECTED };
    }
    revalidatePath('/');
  }
  // Fora do try: o redirect funciona lançando uma exceção do Next.
  redirect('/');
}

/** Tela Plano: troca uma seção (rendas, gastos, reserva...) e grava o plano inteiro. */
export async function savePlanSection(section: string, value: unknown): Promise<PlanActionResult> {
  if (!(PLAN_SECTIONS as string[]).includes(section)) return { ok: false, error: 'Seção desconhecida.' };
  const key = section as PlanSection;

  const parsed = planSectionSchemas[key].safeParse(value);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Confira os campos.' };

  const plan = await getConfiguredPlan();
  try {
    const db = getDb();
    const [bundle, ledger] = await Promise.all([loadPlanBundle(db, plan), loadLedger(db, plan.id)]);
    const draft: PlanDraft = { ...toPlanDraft(bundle, ledger), [key]: parsed.data };
    const result = await savePlanDraft(db, plan.id, draft, todayIso());
    if (!result.ok) return result;
  } catch (error) {
    console.error('[savePlanSection]', error);
    return { ok: false, error: UNEXPECTED };
  }

  revalidatePath('/');
  revalidatePath('/plano');
  return { ok: true };
}
