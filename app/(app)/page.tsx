import { CurrentGoalCard } from '@/components/dashboard/current-goal-card';
import { EmergencyCard } from '@/components/dashboard/emergency-card';
import { GoalsTimeline } from '@/components/dashboard/goals-timeline';
import { LoanCard } from '@/components/dashboard/loan-card';
import { MonthlyTipsCard } from '@/components/dashboard/monthly-tips-card';
import { MonthDivisionCard } from '@/components/dashboard/month-division-card';
import { PendingCard } from '@/components/dashboard/pending-card';
import { PortfolioCard } from '@/components/dashboard/portfolio-card';
import { ReceiveSheet } from '@/components/receive/receive-sheet';
import { getConfiguredPlan } from '@/lib/current-plan';
import { loadDashboard } from '@/lib/dashboard/load';
import { greeting, todayIso } from '@/lib/dates';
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

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <CurrentGoalCard goal={view.currentGoal} position={goalPosition} total={view.timeline.length} />
          <MonthDivisionCard view={view} />
          <MonthlyTipsCard tips={view.tips} market={view.market} />
          <PendingCard items={view.pending} month={view.month} />
        </div>
        <div className="flex flex-col gap-4">
          <EmergencyCard emergency={view.emergency} />
          <PortfolioCard portfolio={view.portfolio} />
          {view.loan && <LoanCard loan={view.loan} />}
        </div>
        <div className="md:col-span-2 lg:col-span-3">
          <GoalsTimeline timeline={view.timeline} />
        </div>
      </div>
    </main>
  );
}
