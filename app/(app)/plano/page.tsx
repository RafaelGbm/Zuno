import { Compass } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountCard } from '@/components/auth/account-card';
import { ConnectedAccountsCard } from '@/components/auth/connected-accounts-card';
import { PlanEditor } from '@/components/plan/plan-editor';
import { WhatIfCard } from '@/components/plan/what-if-card';
import { RemindersCard } from '@/components/reminders/reminders-card';
import { BlockSkeleton } from '@/components/tracking/block';
import { Button } from '@/components/ui/button';
import { restartTour } from '@/lib/actions/tour';
import { getConfiguredPlan } from '@/lib/current-plan';
import { todayIso } from '@/lib/dates';
import { getDb } from '@/lib/db/client';
import { loadLedger } from '@/lib/db/ledger';
import { toPlanDraft } from '@/lib/db/mappers';
import { loadPlanBundle } from '@/lib/db/plan-repository';
import { referenceMonthFor } from '@/lib/engine/calendar';

export const metadata: Metadata = { title: 'Plano' };

export default async function PlanPage({ searchParams }: PageProps<'/plano'>) {
  const plan = await getConfiguredPlan();
  // Resultado de conectar/desconectar a conta Google (?conta=...) e de trocar a senha (?senha=alterada).
  const { conta, senha } = await searchParams;
  const accountStatus = typeof conta === 'string' ? conta : null;
  const db = getDb();
  const [bundle, ledger] = await Promise.all([loadPlanBundle(db, plan), loadLedger(db, plan.id)]);
  const draft = toPlanDraft(bundle, ledger);
  // Hora só depois da sessão (Partial Prefetching).
  const fromMonth = referenceMonthFor(todayIso(), plan.monthTurnDay);

  return (
    <main className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">Seu plano</h1>
          <p className="text-sm text-muted-foreground">
            Mude valores, datas e a ordem das metas. As próximas entradas seguem o plano novo; o que já foi dividido
            continua como está.
          </p>
        </div>
        <form action={restartTour} className="shrink-0">
          <Button type="submit" variant="outline" size="sm" className="text-muted-foreground">
            <Compass aria-hidden />
            Ver o tour de novo
          </Button>
        </form>
      </header>
      <PlanEditor draft={draft} />
      <WhatIfCard draft={draft} fromMonth={fromMonth} />
      <Suspense fallback={<BlockSkeleton label="Lembretes" lines={4} />}>
        <RemindersCard plan={plan} />
      </Suspense>
      <Suspense fallback={<BlockSkeleton label="Contas conectadas" lines={3} />}>
        <ConnectedAccountsCard status={accountStatus} />
      </Suspense>
      <Suspense fallback={<BlockSkeleton label="Sua conta" lines={2} />}>
        <AccountCard passwordChanged={senha === 'alterada'} />
      </Suspense>
    </main>
  );
}
