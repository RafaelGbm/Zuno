import { CalendarCheck, Flame } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Meter } from '@/components/ui/meter';
import type { PlanRow } from '@/lib/db/schema';
import { CLOSE_GROUP_LABELS, type CloseStatus, type MonthClose } from '@/lib/engine/month-close';
import type { YearMonth } from '@/lib/engine/types';
import { formatBRL, formatMonthLong, formatMonthShort, formatPercent, pluralize } from '@/lib/format';
import { loadCloseView } from '@/lib/tracking/load';
import type { SpendingItem } from '@/lib/tracking/view';
import { BlockError, tryLoad } from './block';

function statusText(close: MonthClose): string {
  const labels: Record<CloseStatus, string> = {
    no_income: 'Sem entrada',
    done: 'Tudo feito',
    partial: `${formatPercent(close.doneShare, 0)} feito`,
    pending: 'Nada marcado ainda',
  };
  return labels[close.status];
}

/** Conteúdo do fechamento (usado no painel e no histórico). */
export function MonthCloseView({ close, spending, showTitle = true }: { close: MonthClose; spending: SpendingItem[]; showTitle?: boolean }) {
  const missingSpending = spending.filter((item) => item.actual === null);
  const over = spending.filter((item) => item.check?.status === 'over');

  return (
    <div className="flex flex-col gap-3">
      {showTitle && (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarCheck className="size-4 text-primary" aria-hidden />
            Fechamento de {formatMonthLong(close.month).toLowerCase()}
          </p>
          <Badge variant={close.status === 'done' ? 'default' : 'outline'} className={close.status === 'done' ? 'bg-primary/15 text-primary' : undefined}>
            {statusText(close)}
          </Badge>
        </div>
      )}

      {close.status === 'no_income' ? (
        <p className="text-sm text-muted-foreground">Nenhuma entrada registrada neste mês.</p>
      ) : (
        <>
          <Meter
            value={close.done}
            max={close.planned}
            label="Parte do plano feita no mês"
            valueText={`${formatBRL(close.done)} de ${formatBRL(close.planned)}`}
          />
          <ul className="flex flex-col gap-1 text-sm">
            {close.groups.map((group) => (
              <li key={group.group} className="flex items-center justify-between gap-3 tabular-nums">
                <span className="text-muted-foreground">{CLOSE_GROUP_LABELS[group.group]}</span>
                <span>
                  {formatBRL(group.done)}
                  {group.done < group.planned && <span className="text-muted-foreground"> de {formatBRL(group.planned)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="flex items-center gap-1.5 text-sm tabular-nums">
        <Flame className="size-4 text-primary" aria-hidden />
        {close.streak.months > 0
          ? `${close.streak.months} ${pluralize(close.streak.months, 'mês', 'meses')} seguidos com aporte${close.streak.includesMonth ? '' : ' (este mês ainda não entrou)'}.`
          : 'Nenhum aporte marcado como feito por enquanto. Aporte todo mês, de preferência no mesmo dia.'}
      </p>

      {(over.length > 0 || missingSpending.length > 0) && (
        <ul className="flex flex-col gap-1 border-t border-border pt-3 text-sm">
          {over.map((item) => (
            <li key={item.ruleId} className="tabular-nums">
              {item.label}: gastou {formatBRL(item.check?.actual ?? 0)} de {formatBRL(item.planned)} planejados.
            </li>
          ))}
          {missingSpending.length > 0 && (
            <li className="text-muted-foreground">Falta informar quanto gastou de {missingSpending.map((item) => item.label).join(', ')}.</li>
          )}
        </ul>
      )}

      {close.overdue.length > 0 && (
        <p className="border-t border-border pt-3 text-sm text-muted-foreground tabular-nums">
          Ainda pendente de meses anteriores:{' '}
          {close.overdue
            .map((item) => `${item.count} ${pluralize(item.count, 'item', 'itens')} de ${formatMonthShort(item.month)} (${formatBRL(item.amount)})`)
            .join(', ')}
          .{' '}
          <Link href="/" className="text-primary underline-offset-4 hover:underline">
            Ver no painel
          </Link>
        </p>
      )}
    </div>
  );
}

/**
 * No painel: o fechamento do mês anterior, só enquanto houver algo em aberto (transferência
 * pendente ou gasto acompanhado sem valor). Depois disso, fica no histórico.
 */
export async function PreviousMonthCloseCard({ plan, month }: { plan: PlanRow; month: YearMonth }) {
  const loaded = await tryLoad('fechamento', () => loadCloseView(plan, month));
  if (!loaded.ok) return <BlockError title="Fechamento do mês" />;
  const { close, spending } = loaded.value;
  const open = close.status === 'partial' || close.status === 'pending' || spending.some((item) => item.actual === null);
  if (close.status === 'no_income' || !open) return null;

  return (
    <Card className="border-primary/30">
      <CardContent className="flex flex-col gap-3">
        <MonthCloseView close={close} spending={spending} />
        <Link href={`/historico/${month}`} className="text-sm text-primary underline-offset-4 hover:underline">
          Fechar {formatMonthLong(month).toLowerCase()}: informar gastos e ver o resumo
        </Link>
      </CardContent>
    </Card>
  );
}
