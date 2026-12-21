import { Target } from 'lucide-react';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { Meter } from '@/components/ui/meter';
import type { CurrentGoalView } from '@/lib/dashboard/view';
import { formatBRL, formatMonthShort, formatPercent } from '@/lib/format';
import { PaceBadge } from './pace-badge';

export function CurrentGoalCard({ goal, position, total }: { goal: CurrentGoalView | null; position: number; total: number }) {
  if (!goal) {
    return (
      <Card className="border-primary/30">
        <CardContent className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Meta da vez</p>
          <p className="text-xl font-semibold">Todas as metas concluídas</p>
          <p className="text-sm text-muted-foreground">
            O que iria para as metas agora vai para a carteira de longo prazo.
          </p>
        </CardContent>
      </Card>
    );
  }

  const progress = goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 0;
  const missing = Math.max(0, goal.target - goal.saved - goal.pending);
  const isLoan = goal.kind === 'loan_payoff';

  return (
    <Card className="border-primary/30 bg-gradient-to-br from-primary/[0.07] to-transparent">
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Target className="size-4 text-primary" aria-hidden />
            Meta da vez
          </p>
          <span className="text-xs text-muted-foreground tabular-nums">
            {position} de {total}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-tight">{goal.name}</h2>
            <PaceBadge pace={goal.pace} />
          </div>
          <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span className="text-4xl font-semibold tracking-tight">{formatBRL(goal.saved)}</span>
            <span className="text-muted-foreground">
              {isLoan ? 'amortizado' : 'juntado'} de {formatBRL(goal.target)}
            </span>
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Meter
            value={goal.saved}
            pending={goal.pending}
            max={goal.target}
            label={`Progresso da meta ${goal.name}`}
            valueText={`${formatPercent(progress, 0)} concluído`}
          />
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
            <span>
              {formatPercent(progress, 0)}
              {goal.pending > 0 && <> · {formatBRL(goal.pending)} a transferir</>}
            </span>
            <span>faltam {formatBRL(missing)}</span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Previsão</dt>
            <dd className="font-medium tabular-nums">
              {goal.projectedMonth ? formatMonthShort(goal.projectedMonth) : 'sem previsão'}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Por mês</dt>
            <dd className="font-medium tabular-nums">
              {formatBRL(goal.monthlyContribution)} <span className="font-normal text-muted-foreground">em {goal.productHint}</span>
            </dd>
          </div>
          {goal.pace.status === 'late' && goal.plannedEnd && goal.pace.requiredMonthly !== null ? (
            <p className="col-span-2 text-xs text-muted-foreground tabular-nums">
              Para chegar em {formatMonthShort(goal.plannedEnd)}, seriam {formatBRL(goal.pace.requiredMonthly)}/mês. Renda
              extra ou um aumento ajudam:{' '}
              <Link href="/plano#simular" className="text-primary underline-offset-4 hover:underline">
                simular
              </Link>
              .
            </p>
          ) : (
            goal.plannedEnd &&
            goal.projectedMonth &&
            goal.plannedEnd !== goal.projectedMonth && (
              <p className="col-span-2 text-xs text-muted-foreground">
                No plano original: {formatMonthShort(goal.plannedEnd)}.
              </p>
            )
          )}
        </dl>
      </CardContent>
    </Card>
  );
}
