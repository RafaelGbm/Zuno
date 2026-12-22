import { Bell } from 'lucide-react';
import { BlockError, tryLoad } from '@/components/tracking/block';
import { Card, CardContent } from '@/components/ui/card';
import { getDb } from '@/lib/db/client';
import type { PlanRow } from '@/lib/db/schema';
import { countPushSubscriptions } from '@/lib/reminders/repository';
import { RemindersPanel } from './reminders-panel';

/** Lembretes por notificação: dia do salário e fechamento do mês. */
export async function RemindersCard({ plan }: { plan: PlanRow }) {
  const loaded = await tryLoad('lembretes', () => countPushSubscriptions(getDb(), plan.id));
  if (!loaded.ok) return <BlockError title="Lembretes" />;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Bell className="size-4 text-primary" aria-hidden />
            Lembretes
          </p>
          <p className="text-xs text-muted-foreground">Um aviso no celular quando é hora de agir. Nada é movido sozinho.</p>
        </div>
        <RemindersPanel
          payday={plan.payday}
          remindPayday={plan.remindPayday}
          remindClose={plan.remindClose}
          devices={loaded.value}
        />
      </CardContent>
    </Card>
  );
}
