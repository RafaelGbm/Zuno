import { cache } from 'react';
import { getDb } from '../db/client';
import { loadLedger } from '../db/ledger';
import { dateToYearMonth } from '../db/mappers';
import { loadPlanBundle } from '../db/plan-repository';
import type { PlanRow } from '../db/schema';
import {
  type HistoryMonth,
  loadFirstIncomeMonth,
  loadHistory,
  loadMonthClose,
  loadMonthSpending,
  loadPortfolioFlows,
  loadSavedTips,
  loadWealthTransfers,
} from '../db/tracking';
import { referenceMonthFor } from '../engine/calendar';
import type { MonthClose } from '../engine/month-close';
import type { MonthlyTips } from '../engine/tips';
import type { YearMonth } from '../engine/types';
import { loadMonthlyRates } from '../market/monthly';
import { loadPlanMarketData } from '../market/snapshot';
import { todayIso } from '../dates';
import {
  type BalanceFormView,
  buildBalanceForm,
  buildPerformanceView,
  buildSpendingItems,
  buildWealthView,
  type PerformanceView,
  type SpendingItem,
  type WealthView,
} from './view';

/*
 * Busca no banco o que as telas de acompanhamento mostram. Plano e ledger ficam em cache
 * por requisição: vários cards na mesma página não repetem as consultas.
 */

/** Quanto os cards esperam pelas APIs de mercado antes de seguir com o cache. */
const MARKET_WAIT_MS = 2_500;

const bundleFor = cache((plan: PlanRow) => loadPlanBundle(getDb(), plan));
const ledgerFor = cache((planId: string) => loadLedger(getDb(), planId));

/** Primeiro mês do app: quando o plano foi configurado ou a primeira entrada, o que vier antes. */
async function firstMonth(plan: PlanRow): Promise<YearMonth> {
  const firstIncome = await loadFirstIncomeMonth(getDb(), plan.id);
  const configured = plan.onboardedAt ? dateToYearMonth(todayIso(plan.onboardedAt)) : null;
  const candidates = [firstIncome, configured].filter((month): month is YearMonth => month !== null).sort();
  return candidates[0] ?? referenceMonthFor(todayIso(plan.createdAt), plan.monthTurnDay);
}

export async function loadWealthView(plan: PlanRow, today: string): Promise<WealthView> {
  const [bundle, ledger, transfers, from] = await Promise.all([
    bundleFor(plan),
    ledgerFor(plan.id),
    loadWealthTransfers(getDb(), plan.id),
    firstMonth(plan),
  ]);
  const to = referenceMonthFor(today, plan.monthTurnDay);
  return buildWealthView({ bundle, ledger, transfers, from: from < to ? from : to, to });
}

export async function loadPerformanceView(plan: PlanRow, today: string): Promise<PerformanceView | null> {
  const db = getDb();
  const since = await firstMonth(plan);
  const [bundle, ledger, flows, market, rates] = await Promise.all([
    bundleFor(plan),
    ledgerFor(plan.id),
    loadPortfolioFlows(db, plan.id),
    loadPlanMarketData(db, plan.id, today, { waitMs: MARKET_WAIT_MS }),
    loadMonthlyRates(db, { from: since, today }),
  ]);
  return buildPerformanceView({ bundle, ledger, flows, market, rates, since, current: today.slice(0, 7) });
}

export async function loadSpendingItems(plan: PlanRow, month: YearMonth): Promise<SpendingItem[]> {
  return buildSpendingItems(await loadMonthSpending(getDb(), await bundleFor(plan), month));
}

export async function loadBalanceForm(plan: PlanRow): Promise<BalanceFormView> {
  const [bundle, ledger] = await Promise.all([bundleFor(plan), ledgerFor(plan.id)]);
  return buildBalanceForm(bundle, ledger);
}

export async function loadCloseView(plan: PlanRow, month: YearMonth): Promise<{ close: MonthClose; spending: SpendingItem[] }> {
  const spendingRows = await loadMonthSpending(getDb(), await bundleFor(plan), month);
  const close = await loadMonthClose(getDb(), plan.id, month, spendingRows);
  return { close, spending: buildSpendingItems(spendingRows) };
}

export async function loadHistoryList(plan: PlanRow): Promise<HistoryMonth[]> {
  return loadHistory(getDb(), plan.id);
}

export async function loadMonthSavedTips(plan: PlanRow, month: YearMonth): Promise<{ tips: MonthlyTips; createdAt: Date } | null> {
  return loadSavedTips(getDb(), plan.id, month);
}
