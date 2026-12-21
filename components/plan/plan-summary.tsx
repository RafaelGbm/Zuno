import { CalendarClock, CircleCheck, Info } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatBRL, formatMonthShort, pluralize } from '@/lib/format';
import type { PlanPreview } from '@/lib/plan/preview';
import { SummaryRow } from './fields';

/** Prévia do plano: como o próximo salário se divide e quando cada meta fica pronta. */
export function PlanSummary({ preview }: { preview: PlanPreview }) {
  const { budget, division, timeline, emergency, notes } = preview;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Quando o salário cair</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <SummaryRow label="Renda do mês" value={formatBRL(budget.income)} strong />
          {division.length > 0 ? (
            <ul className="flex flex-col gap-1.5 border-t pt-3">
              {division.map((line, index) => (
                <li key={`${line.label}-${index}`}>
                  <SummaryRow label={line.label} value={formatBRL(line.amount)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Cadastre uma renda para ver a divisão.</p>
          )}
          {notes.length > 0 && (
            <ul className="flex flex-col gap-1.5 border-t pt-3">
              {notes.map((note) => (
                <li key={note} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {note}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Previsão</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <span>Reserva de emergência</span>
            <span className="text-right text-muted-foreground tabular-nums">
              {emergency.target === 0
                ? 'Sem meta'
                : emergency.monthsToFill === 0
                  ? 'Completa'
                  : emergency.monthsToFill === null
                    ? 'Sem aporte mensal'
                    : `${formatBRL(emergency.target)} em ${emergency.monthsToFill} ${pluralize(emergency.monthsToFill, 'mês', 'meses')}`}
            </span>
          </div>
          {timeline.length === 0 ? (
            <p className="text-muted-foreground">Sem metas: o que sobrar vai para a carteira.</p>
          ) : (
            <ol className="flex flex-col gap-2 border-t pt-3">
              {timeline.map((entry, index) => {
                const late =
                  entry.projectedMonth !== null && entry.plannedEnd !== null && entry.projectedMonth > entry.plannedEnd;
                return (
                  <li key={entry.goalId} className="flex items-start justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground tabular-nums">{index + 1}.</span>
                      {entry.name}
                    </span>
                    <span className="flex flex-col items-end text-right tabular-nums">
                      {entry.status === 'done' ? (
                        <span className="flex items-center gap-1 text-primary">
                          <CircleCheck className="size-3.5" aria-hidden />
                          Concluída
                        </span>
                      ) : entry.projectedMonth ? (
                        <span className="flex items-center gap-1">
                          <CalendarClock className="size-3.5 text-muted-foreground" aria-hidden />
                          {formatMonthShort(entry.projectedMonth)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Sem previsão</span>
                      )}
                      {entry.plannedEnd && entry.status !== 'done' && (
                        <span className={late ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
                          {late ? 'depois do' : 'você quer até'} {formatMonthShort(entry.plannedEnd)}
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="text-xs text-muted-foreground">
            Previsão com {formatBRL(Math.max(0, budget.goals))} por mês para as metas, já com o rendimento estimado.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
