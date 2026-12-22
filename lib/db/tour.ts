import { eq } from 'drizzle-orm';
import type { DbOrTx } from './client';
import { plans } from './schema';

/** Marca o tour do painel como visto (`at`) ou faz ele aparecer de novo (null). */
export async function setTourSeen(db: DbOrTx, planId: string, at: Date | null): Promise<void> {
  await db.update(plans).set({ tourSeenAt: at }).where(eq(plans.id, planId));
}
