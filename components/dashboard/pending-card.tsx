'use client';

import { CircleCheck } from 'lucide-react';
import { useOptimistic, useState, useTransition } from 'react';
import { ChecklistItem } from '@/components/checklist-item';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { setAllocationDone } from '@/lib/actions/allocations';
import type { ChecklistRow } from '@/lib/dashboard/view';
import type { YearMonth } from '@/lib/engine/types';
import { formatBRL, formatMonthShort } from '@/lib/format';

/** Transferências ainda não marcadas como feitas (de qualquer mês). */
export function PendingCard({ items, month }: { items: ChecklistRow[]; month: YearMonth }) {
  const [optimistic, setOptimistic] = useOptimistic(
    items,
    (current, change: { id: string; done: boolean }) =>
      current.map((item) => (item.id === change.id ? { ...item, status: change.done ? 'done' : 'pending' } : item)) as ChecklistRow[],
  );
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const toggle = (id: string, done: boolean) => {
    setError(null);
    startTransition(async () => {
      setOptimistic({ id, done });
      const result = await setAllocationDone(id, done);
      if (!result.ok) setError(result.error);
    });
  };

  const total = items.reduce((sum, item) => sum + item.amount, 0);

  return (
    <Card>
      <CardHeader className="flex items-center justify-between">
        <CardTitle>Pendências</CardTitle>
        {items.length > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">
            {items.length} · {formatBRL(total)}
          </span>
        )}
      </CardHeader>
      <CardContent className="px-2">
        {optimistic.length === 0 ? (
          <p className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
            <CircleCheck className="size-4 text-primary" aria-hidden />
            Tudo transferido. Nada pendente.
          </p>
        ) : (
          <ul className="flex flex-col">
            {optimistic.map((item) => (
              <ChecklistItem
                key={item.id}
                instruction={item.instruction}
                reason={item.reason}
                checked={item.status === 'done'}
                tag={item.month !== month ? formatMonthShort(item.month) : undefined}
                onCheckedChange={(checked) => toggle(item.id, checked)}
              />
            ))}
          </ul>
        )}
        {error && <p className="px-3 pt-2 text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
