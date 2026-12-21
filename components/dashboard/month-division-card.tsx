import { Check, Wallet } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DashboardView } from '@/lib/dashboard/view';
import { formatBRL, formatDate } from '@/lib/format';
import { UndoIncomeButton } from './undo-income-button';

export function MonthDivisionCard({ view }: { view: DashboardView }) {
  const { division, monthIncomes, hasSalaryThisMonth } = view;

  if (monthIncomes.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10">
            <Wallet className="size-6 text-primary" aria-hidden />
          </span>
          <div className="flex flex-col gap-1">
            <p className="font-medium">Seu salário ainda não caiu este mês.</p>
            <p className="text-sm text-muted-foreground">Toque em Recebi quando cair e eu mostro a divisão.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Divisão do mês</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!hasSalaryThisMonth && (
          <p className="text-sm text-muted-foreground">
            Só renda extra até agora. O salário ainda não caiu: toque em Recebi quando cair.
          </p>
        )}
        <ul className="flex flex-col divide-y divide-border">
          {division.groups.map((group) => {
            const done = group.doneAmount >= group.amount;
            return (
              <li key={group.key} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={
                      done
                        ? 'flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground'
                        : 'size-5 shrink-0 rounded-full border border-input'
                    }
                    aria-hidden
                  >
                    {done && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                  <span className="truncate">{group.label}</span>
                  <span className="sr-only">{done ? '(feito)' : '(pendente)'}</span>
                </span>
                <span className="shrink-0 font-medium tabular-nums">{formatBRL(group.amount)}</span>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
          <span className="text-muted-foreground">Total dividido</span>
          <span className="font-semibold tabular-nums">{formatBRL(division.total)}</span>
        </div>

        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">Entradas do mês</p>
          <ul className="flex flex-col gap-1">
            {monthIncomes.map((income) => (
              <li key={income.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">
                  {income.label}{' '}
                  <span className="text-muted-foreground">· {formatDate(income.receivedOn)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1 tabular-nums">
                  {formatBRL(income.amount)}
                  <UndoIncomeButton incomeId={income.id} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
