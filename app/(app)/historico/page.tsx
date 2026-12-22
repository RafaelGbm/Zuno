import { ChevronRight, History } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { Meter } from '@/components/ui/meter';
import { getConfiguredPlan } from '@/lib/current-plan';
import type { HistoryMonth } from '@/lib/db/tracking';
import { formatBRL, formatMonthLong, pluralize } from '@/lib/format';
import { loadHistoryList } from '@/lib/tracking/load';

export const metadata: Metadata = { title: 'Histórico' };

export default async function HistoryPage() {
  const plan = await getConfiguredPlan();
  const months = await loadHistoryList(plan);

  return (
    <main className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Histórico</h1>
        <p className="text-sm text-muted-foreground">Mês a mês: o que entrou, o que foi feito e as dicas da época.</p>
      </header>

      {months.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-2">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <History className="size-4 text-primary" aria-hidden />
              Nada por aqui ainda
            </p>
            <p className="text-sm text-muted-foreground">
              O histórico começa no primeiro <span className="text-foreground">Recebi</span>.{' '}
              <Link href="/" className="text-primary underline-offset-4 hover:underline">
                Ir para o painel
              </Link>
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {months.map((month) => (
            <li key={month.month}>
              <HistoryMonthCard month={month} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function HistoryMonthCard({ month }: { month: HistoryMonth }) {
  const allDone = month.pendingCount === 0;
  return (
    <Link href={`/historico/${month.month}`} className="group block rounded-2xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      <Card className="h-full transition-colors group-hover:border-primary/40">
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">{formatMonthLong(month.month)}</p>
            <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            Entrou <span className="text-foreground">{formatBRL(month.income)}</span>
            {month.incomeCount > 1 && ` em ${month.incomeCount} entradas`}
          </p>
          <Meter
            value={month.done}
            max={month.planned}
            label="Parte da divisão feita"
            valueText={`${formatBRL(month.done)} de ${formatBRL(month.planned)}`}
          />
          <p className="text-sm tabular-nums">
            {allDone ? (
              <span className="text-primary">Tudo feito</span>
            ) : (
              <span className="text-muted-foreground">
                {month.pendingCount} {pluralize(month.pendingCount, 'item pendente', 'itens pendentes')}
              </span>
            )}
          </p>
          {month.tipsSummary && <p className="line-clamp-2 text-xs text-muted-foreground">{month.tipsSummary}</p>}
        </CardContent>
      </Card>
    </Link>
  );
}
