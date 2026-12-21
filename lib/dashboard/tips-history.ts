import { getDb } from '../db/client';
import { yearMonthToDate } from '../db/mappers';
import { monthlyTips, type PlanRow } from '../db/schema';
import { summarizeTips } from '../engine/tips';
import type { YearMonth } from '../engine/types';
import type { MarketData } from '../market/types';
import { loadDashboard } from './load';

/**
 * Guarda as dicas do mês como estavam depois de uma entrada: o histórico do que foi
 * sugerido (o painel sempre recalcula com os dados de hoje). Nunca lança.
 */
export async function saveMonthlyTips(input: {
  plan: PlanRow;
  today: string;
  incomeId: string;
  month: YearMonth;
  market: MarketData | null;
}): Promise<void> {
  try {
    const view = await loadDashboard(input.plan, input.today, { month: input.month, market: input.market });
    await getDb()
      .insert(monthlyTips)
      .values({
        planId: input.plan.id,
        referenceMonth: yearMonthToDate(input.month),
        incomeId: input.incomeId,
        tips: view.tips,
        summary: summarizeTips(view.tips),
        snapshotDate: input.market?.rates?.date ?? null,
      });
  } catch (error) {
    console.error('[tips] Não consegui guardar as dicas do mês:', error);
  }
}
