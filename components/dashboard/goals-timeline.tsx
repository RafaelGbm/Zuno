import { Check } from 'lucide-react';
import { cn } from 'cn';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DashboardView } from '@/lib/dashboard/view';
import { formatMonthShort } from '@/lib/format';
import { PaceBadge } from './pace-badge';

/** Linha do tempo das metas: studio → entrada do carro → quitação, com a meta atual destacada. */
export function GoalsTimeline({ timeline }: { timeline: DashboardView['timeline'] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Linha do tempo das metas</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-0 md:grid md:grid-cols-3 md:gap-4">
          {timeline.map((entry, index) => {
            const isLast = index === timeline.length - 1;
            return (
              <li key={entry.goalId} className="relative flex gap-3 pb-5 md:flex-col md:pb-0">
                {/* Conector: vertical no celular, horizontal no desktop. */}
                {!isLast && (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute top-7 left-[13px] h-[calc(100%-1.75rem)] w-0.5 md:top-[13px] md:left-9 md:h-0.5 md:w-[calc(100%-1.25rem)]',
                      entry.status === 'done' ? 'bg-primary' : 'bg-border',
                    )}
                  />
                )}
                <span
                  className={cn(
                    'relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border-2',
                    entry.status === 'done' && 'border-primary bg-primary text-primary-foreground',
                    entry.status === 'current' && 'border-primary bg-card ring-4 ring-primary/15',
                    entry.status === 'upcoming' && 'border-border bg-card',
                  )}
                  aria-hidden
                >
                  {entry.status === 'done' && <Check className="size-4" strokeWidth={3} />}
                  {entry.status === 'current' && <span className="size-2.5 rounded-full bg-primary" />}
                </span>
                <div className="flex flex-col gap-0.5">
                  <p className={cn('font-medium', entry.status === 'upcoming' && 'text-muted-foreground')}>
                    {entry.name}
                    {entry.status === 'current' && <span className="sr-only"> (meta atual)</span>}
                  </p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {entry.status === 'done'
                      ? 'Concluída'
                      : entry.projectedMonth
                        ? `Previsão: ${formatMonthShort(entry.projectedMonth)}`
                        : 'Sem previsão'}
                  </p>
                  {entry.status !== 'done' && entry.plannedEnd && (
                    <p className="text-xs text-muted-foreground tabular-nums">Plano: {formatMonthShort(entry.plannedEnd)}</p>
                  )}
                  {entry.status !== 'done' && (
                    <div className="pt-1">
                      <PaceBadge pace={entry.pace} />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
