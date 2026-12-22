import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { MonthlyTipsCard } from '@/components/dashboard/monthly-tips-card';
import { BlockError, BlockSkeleton, tryLoad } from '@/components/tracking/block';
import { MonthCloseView } from '@/components/tracking/month-close-card';
import { SpendingCard } from '@/components/tracking/spending-card';
import { Card, CardContent } from '@/components/ui/card';
import { getConfiguredPlan } from '@/lib/current-plan';
import { todayIso } from '@/lib/dates';
import type { PlanRow } from '@/lib/db/schema';
import { addMonths, monthsBetween, referenceMonthFor } from '@/lib/engine/calendar';
import type { YearMonth } from '@/lib/engine/types';
import { formatMonthLong, formatMonthShort } from '@/lib/format';
import { loadCloseView, loadHistoryList, loadMonthSavedTips } from '@/lib/tracking/load';

const YEAR_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function generateMetadata({ params }: PageProps<'/historico/[mes]'>): Promise<Metadata> {
  const { mes } = await params;
  return { title: YEAR_MONTH.test(mes) ? formatMonthLong(mes) : 'Histórico' };
}

export default async function HistoryMonthPage({ params }: PageProps<'/historico/[mes]'>) {
  const plan = await getConfiguredPlan();
  const { mes } = await params;
  if (!YEAR_MONTH.test(mes)) notFound();
  const month: YearMonth = mes;
  // Hora só depois da sessão (Partial Prefetching).
  const current = referenceMonthFor(todayIso(), plan.monthTurnDay);
  // Uma entrada pode ter sido lançada para um mês à frente (o Recebi deixa trocar o mês).
  const latestIncome = (await loadHistoryList(plan))[0]?.month;
  const last = latestIncome && monthsBetween(current, latestIncome) > 0 ? latestIncome : current;
  if (monthsBetween(last, month) > 0) notFound();

  const previous = addMonths(month, -1);
  const next = month === last ? null : addMonths(month, 1);

  return (
    <main className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link href="/historico" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-4" aria-hidden />
          Histórico
        </Link>
        <div className="flex items-end justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{formatMonthLong(month)}</h1>
          <nav aria-label="Outros meses" className="flex items-center gap-1 text-sm">
            <Link
              href={`/historico/${previous}`}
              className="flex items-center gap-0.5 rounded-lg px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="size-4" aria-hidden />
              {formatMonthShort(previous)}
            </Link>
            {next && (
              <Link
                href={`/historico/${next}`}
                className="flex items-center gap-0.5 rounded-lg px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {formatMonthShort(next)}
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </nav>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Suspense fallback={<BlockSkeleton label="Fechamento do mês" lines={5} />}>
            <CloseCard plan={plan} month={month} />
          </Suspense>
          <Suspense fallback={<BlockSkeleton label="Quanto gastou" lines={3} />}>
            <SpendingCard plan={plan} month={month} hideWhenEmpty={false} />
          </Suspense>
        </div>
        <Suspense fallback={<BlockSkeleton label="Dicas do mês" lines={6} />}>
          <SavedTipsCard plan={plan} month={month} />
        </Suspense>
      </div>
    </main>
  );
}

async function CloseCard({ plan, month }: { plan: PlanRow; month: YearMonth }) {
  const loaded = await tryLoad('fechamento', () => loadCloseView(plan, month));
  if (!loaded.ok) return <BlockError title="Fechamento do mês" />;
  return (
    <Card>
      <CardContent>
        <MonthCloseView close={loaded.value.close} spending={loaded.value.spending} />
      </CardContent>
    </Card>
  );
}

async function SavedTipsCard({ plan, month }: { plan: PlanRow; month: YearMonth }) {
  const loaded = await tryLoad('dicas salvas', () => loadMonthSavedTips(plan, month));
  if (!loaded.ok) return <BlockError title="Dicas do mês" />;
  if (!loaded.value) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">Dicas do mês</p>
          <p className="text-sm text-muted-foreground">Nenhuma dica guardada neste mês.</p>
        </CardContent>
      </Card>
    );
  }
  return <MonthlyTipsCard tips={loaded.value.tips} market={null} savedAt={loaded.value.createdAt} />;
}
