'use client';

import { ChartPie, RotateCw } from 'lucide-react';
import { Pie, PieChart, Tooltip, type TooltipContentProps } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import type { DashboardView } from '@/lib/dashboard/view';
import { OPPORTUNITY_DROP } from '@/lib/engine/portfolio';
import type { PortfolioSlot } from '@/lib/engine/types';
import { formatBRL, formatPercent } from '@/lib/format';

/** Tons da rampa ordinal (ordem do rodízio), definidos em globals.css. */
const SLOT_COLOR: Record<PortfolioSlot, string> = {
  cash: 'var(--chart-1)',
  reits: 'var(--chart-2)',
  equities: 'var(--chart-3)',
  international: 'var(--chart-4)',
};

interface Datum {
  name: string;
  ticker: string;
  value: number;
  share: number;
  target: number;
  fill: string;
}

function DonutTooltip({ active, payload }: Pick<TooltipContentProps, 'active' | 'payload'>) {
  const datum = payload?.[0]?.payload as Datum | undefined;
  if (!active || !datum) return null;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      <p className="font-medium text-foreground">
        {datum.name} · {datum.ticker}
      </p>
      <p className="text-muted-foreground tabular-nums">
        {formatBRL(datum.value)} · {formatPercent(datum.share, 0)} (meta {formatPercent(datum.target, 0)})
      </p>
    </div>
  );
}

/** Variação em 30 dias: "−12% em 30 dias". Queda além de 10% em vermelho (vira oportunidade). */
function ChangeText({ change }: { change: number }) {
  const text = `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatPercent(Math.abs(change), 0)} em 30 dias`;
  return <span className={change <= -OPPORTUNITY_DROP ? 'text-destructive' : undefined}>{text}</span>;
}

export function PortfolioCard({ portfolio }: { portfolio: DashboardView['portfolio'] }) {
  const data: Datum[] = portfolio.parts
    .filter((part) => part.value > 0)
    .map((part) => ({ name: part.label, ticker: part.ticker, value: part.value, share: part.share, target: part.targetShare, fill: SLOT_COLOR[part.slot] }));
  const empty = portfolio.total === 0;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ChartPie className="size-4 text-primary" aria-hidden />
          Carteira de longo prazo
        </p>

        <div className="flex items-center gap-5">
          <div className="relative size-32 shrink-0" role="img" aria-label="Divisão da carteira entre as 4 partes; valores na lista ao lado">
            <PieChart width={128} height={128}>
              {empty ? (
                <Pie
                  data={[{ name: 'vazio', value: 1, fill: 'color-mix(in oklab, var(--primary) 15%, transparent)' }]}
                  dataKey="value"
                  innerRadius={44}
                  outerRadius={60}
                  stroke="none"
                  isAnimationActive={false}
                />
              ) : (
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={44}
                  outerRadius={60}
                  startAngle={90}
                  endAngle={-270}
                  stroke="var(--card)"
                  strokeWidth={2}
                  cornerRadius={4}
                  isAnimationActive={false}
                />
              )}
              {!empty && (
                <Tooltip
                  content={(props) => <DonutTooltip active={props.active} payload={props.payload} />}
                  cursor={false}
                />
              )}
            </PieChart>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-sm font-semibold tabular-nums">{formatBRL(portfolio.total)}</span>
              <span className="text-[11px] text-muted-foreground">investido</span>
            </div>
          </div>

          <ul className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
            {portfolio.parts.map((part) => (
              <li key={part.slot} className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: SLOT_COLOR[part.slot] }} aria-hidden />
                    <span className="truncate">
                      {part.label} <span className="text-muted-foreground">{part.ticker}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatPercent(part.share, 0)}
                    <span className="sr-only"> de {formatPercent(part.targetShare, 0)} do alvo</span>
                  </span>
                </div>
                {(part.change30d !== null || (!empty && part.missing > 0)) && (
                  <p className="pl-[18px] text-xs text-muted-foreground tabular-nums">
                    {!empty && part.missing > 0 && <>faltam {formatBRL(part.missing)}</>}
                    {!empty && part.missing > 0 && part.change30d !== null && ' · '}
                    {part.change30d !== null && <ChangeText change={part.change30d} />}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>

        {portfolio.next?.mode === 'rebalance' && (
          <div className="flex flex-col gap-1 rounded-xl bg-muted/60 px-3 py-2.5 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              <RotateCw className="size-4 text-primary" aria-hidden />
              Próximo aporte: {portfolio.next.suggestion.label} · {portfolio.next.suggestion.ticker}
              {portfolio.next.suggestion.pick === 'opportunity' && (
                <Badge className="bg-primary/15 text-primary">Oportunidade</Badge>
              )}
            </p>
            <p className="text-xs text-muted-foreground">{portfolio.next.suggestion.reason}</p>
          </div>
        )}
        {portfolio.next?.mode === 'split' && (
          <div className="flex flex-col gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <RotateCw className="size-4 text-primary" aria-hidden />
              Próximo aporte, dividido entre as partes
            </p>
            <ul className="flex flex-col gap-1">
              {portfolio.next.parts.map((part) => (
                <li key={part.slot} className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate text-muted-foreground">
                    {part.ticker}
                    {part.mode === 'accumulate' && ' · juntando'}
                  </span>
                  <span className="shrink-0 tabular-nums">{formatBRL(part.contribution)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground tabular-nums">
          {formatBRL(portfolio.monthly)}/mês · {portfolio.next?.mode === 'split' ? 'dividido pelas porcentagens' : 'alvo de cada parte'}
          {portfolio.accumulated > 0 && <> · {formatBRL(portfolio.accumulated)} parado na corretora</>}
        </p>
      </CardContent>
    </Card>
  );
}
