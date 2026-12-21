'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentPlan } from '../current-plan';
import { getDb } from '../db/client';
import { allocations, incomes } from '../db/schema';

export type ActionResult = { ok: true } | { ok: false; error: string };

const id = z.uuid();

/** Marca (ou desmarca) uma transferência do checklist como feita. */
export async function setAllocationDone(allocationId: string, done: boolean): Promise<ActionResult> {
  if (!id.safeParse(allocationId).success) return { ok: false, error: 'Item inválido.' };
  const plan = await getCurrentPlan();

  const updated = await getDb()
    .update(allocations)
    .set({ status: done ? 'done' : 'pending', doneAt: done ? new Date() : null })
    .where(and(eq(allocations.id, allocationId), eq(allocations.planId, plan.id)))
    .returning({ id: allocations.id });

  if (updated.length === 0) return { ok: false, error: 'Item não encontrado.' };
  revalidatePath('/');
  return { ok: true };
}

/** Desfaz uma entrada: apaga a entrada e a divisão dela. */
export async function deleteIncome(incomeId: string): Promise<ActionResult> {
  if (!id.safeParse(incomeId).success) return { ok: false, error: 'Entrada inválida.' };
  const plan = await getCurrentPlan();

  const deleted = await getDb()
    .delete(incomes)
    .where(and(eq(incomes.id, incomeId), eq(incomes.planId, plan.id)))
    .returning({ id: incomes.id });

  if (deleted.length === 0) return { ok: false, error: 'Entrada não encontrada.' };
  revalidatePath('/');
  return { ok: true };
}
