import { Suspense } from 'react';
import { CurrentGoalCard } from '@/components/dashboard/current-goal-card';
import { EmergencyCard } from '@/components/dashboard/emergency-card';
import { GoalsTimeline } from '@/components/dashboard/goals-timeline';
import { LoanCard } from '@/components/dashboard/loan-card';
import { MonthlyTipsCard } from '@/components/dashboard/monthly-tips-card';
import { MonthDivisionCard } from '@/components/dashboard/month-division-card';
import { PendingCard } from '@/components/dashboard/pending-card';
import { PortfolioCard } from '@/components/dashboard/portfolio-card';
import { ReceiveSheet } from '@/components/receive/receive-sheet';
import { BlockSkeleton } from '@/components/tracking/block';
import { PreviousMonthCloseCard } from '@/components/tracking/month-close-card';
import { PerformanceCard } from '@/components/tracking/performance-card';
import { SpendingCard } from '@/components/tracking/spending-card';
import { ProductTour } from '@/components/tour/product-tour';
import { WealthCard } from '@/components/tracking/wealth-card';
import { getConfiguredPlan } from '@/lib/current-plan';
import { loadDashboard } from '@/lib/dashboard/load';
import { greeting, todayIso } from '@/lib/dates';
import { addMonths } from '@/lib/engine/calendar';
import { formatMonthLong } from '@/lib/format';
import { receiveOptions } from '@/lib/income/sources';

export default async function DashboardPage() {
  const plan = await getConfiguredPlan();
  const today = todayIso();
  const view = await loadDashboard(plan, today);

  const receiveDefaults = { today, turnDay: plan.monthTurnDay, options: receiveOptions(view.incomeSources) };

  const goalPosition = view.currentGoal ? view.timeline.findIndex((entry) => entry.goalId === view.currentGoal?.id) + 1 : 0;

  return (
    <main className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">{greeting()}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{formatMonthLong(view.month)}</h1>
        </div>
        <ReceiveSheet defaults={receiveDefaults} />
      </header>

      <Suspense fallback={null}>
        <PreviousMonthCloseCard plan={plan} month={addMonths(view.month, -1)} />
      </Suspense>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div data-tour="meta">
            <CurrentGoalCard goal={view.currentGoal} position={goalPosition} total={view.timeline.length} />
          </div>
          <div data-tour="divisao">
            <MonthDivisionCard view={view} />
          </div>
          <div data-tour="dicas">
            <MonthlyTipsCard tips={view.tips} market={view.market} />
          </div>
          <PendingCard items={view.pending} month={view.month} />
          <div data-tour="patrimonio">
            <Suspense fallback={<BlockSkeleton label="Patrimônio" lines={2} chart />}>
              <WealthCard plan={plan} today={today} />
            </Suspense>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div data-tour="reserva">
            <EmergencyCard emergency={view.emergency} />
          </div>
          <Suspense fallback={<BlockSkeleton label="Quanto gastou" lines={3} />}>
            <SpendingCard plan={plan} month={view.month} />
          </Suspense>
          <div data-tour="carteira">
            <PortfolioCard portfolio={view.portfolio} />
          </div>
          <Suspense fallback={<BlockSkeleton label="Carteira x CDI e IPCA" lines={4} />}>
            <PerformanceCard plan={plan} today={today} />
          </Suspense>
          {view.loan && <LoanCard loan={view.loan} />}
        </div>
        <div className="md:col-span-2 lg:col-span-3">
          <GoalsTimeline timeline={view.timeline} />
        </div>
      </div>

      {/* Primeira visita (ou "Ver o tour de novo" na tela Plano). */}
      {!plan.tourSeenAt && <ProductTour />}
    </main>
  );
}
