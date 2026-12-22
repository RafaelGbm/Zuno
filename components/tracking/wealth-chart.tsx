'use client';

import { Bar, BarChart, CartesianGrid, Tooltip, type TooltipContentProps, XAxis, YAxis } from 'recharts';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { WealthGroup, WealthPoint } from '@/lib/engine/wealth';
import { WEALTH_GROUP_LABELS } from '@/lib/engine/wealth';
import { formatBRL, formatMonthShort } from '@/lib/format';

/*
 * Patrimônio mês a mês em colunas empilhadas: reserva na base, depois metas e carteira
 * (a ordem da cascata do plano). Rampa ordinal de um tom (globals.css), validada no fundo
 * do card. Legenda + tooltip por coluna + tabela; nada depende só da cor.
 */

/** Da base para o topo. */
const STACK: readonly WealthGroup[] = ['emergency_fund', 'goals', 'portfolio'];

const GROUP_COLOR: Record<WealthGroup, string> = {
  emergency_fund: 'var(--chart-4)',
  goals: 'var(--chart-2)',
  portfolio: 'var(--chart-1)',
};

const compactBRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** "jan/27": cabe embaixo de cada coluna. */
function monthTick(month: string): string {
  const [year] = month.split('-');
  return `${formatMonthShort(month).slice(0, 3)}/${year?.slice(2)}`;
}

function WealthTooltip({ active, payload }: Pick<TooltipContentProps, 'active' | 'payload'>) {
  const point = payload?.[0]?.payload as WealthPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="flex min-w-44 flex-col gap-1.5 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      <p className="text-muted-foreground">{formatMonthShort(point.month)}</p>
      <p className="text-sm font-semibold text-foreground tabular-nums">{formatBRL(point.total)}</p>
      <ul className="flex flex-col gap-1">
        {[...STACK].reverse().map((group) => (
          <li key={group} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="h-0.5 w-3 rounded-full" style={{ background: GROUP_COLOR[group] }} aria-hidden />
              {WEALTH_GROUP_LABELS[group]}
            </span>
            <span className="font-medium text-foreground tabular-nums">{formatBRL(point[group])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WealthChart({ points }: { points: WealthPoint[] }) {
  const isWide = useMediaQuery('(min-width: 640px)');
  const height = isWide ? 220 : 180;

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legenda">
        {[...STACK].reverse().map((group) => (
          <li key={group} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: GROUP_COLOR[group] }} aria-hidden />
            {WEALTH_GROUP_LABELS[group]}
          </li>
        ))}
      </ul>

      <div
        className="w-full"
        role="img"
        aria-label={`Patrimônio mês a mês, de ${formatMonthShort(points[0]?.month ?? '')} a ${formatMonthShort(points.at(-1)?.month ?? '')}; valores na tabela abaixo`}
      >
        <BarChart
          responsive
          style={{ width: '100%', height }}
          data={points}
          margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
          barCategoryGap="30%"
          accessibilityLayer
        >
          <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />
          <XAxis
            dataKey="month"
            tickFormatter={monthTick}
            tickLine={false}
            axisLine={{ stroke: 'var(--border)' }}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            interval="preserveStartEnd"
            minTickGap={8}
          />
          <YAxis
            tickFormatter={(value: number) => compactBRL.format(value / 100)}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            width={64}
            allowDecimals={false}
          />
          <Tooltip
            content={(props) => <WealthTooltip active={props.active} payload={props.payload} />}
            cursor={{ fill: 'color-mix(in oklab, var(--foreground) 6%, transparent)' }}
            isAnimationActive={false}
          />
          {STACK.map((group, index) => (
            <Bar
              key={group}
              dataKey={group}
              name={WEALTH_GROUP_LABELS[group]}
              stackId="patrimonio"
              fill={GROUP_COLOR[group]}
              stroke="var(--card)"
              strokeWidth={2}
              maxBarSize={24}
              radius={index === STACK.length - 1 ? [4, 4, 0, 0] : 0}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground select-none">Ver em tabela</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-right text-xs tabular-nums">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 pr-2 text-left font-normal">Mês</th>
                {STACK.map((group) => (
                  <th key={group} className="py-1 pr-2 font-normal">
                    {WEALTH_GROUP_LABELS[group]}
                  </th>
                ))}
                <th className="py-1 font-normal">Total</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.month} className="border-t border-border">
                  <td className="py-1 pr-2 text-left">{formatMonthShort(point.month)}</td>
                  {STACK.map((group) => (
                    <td key={group} className="py-1 pr-2">
                      {formatBRL(point[group])}
                    </td>
                  ))}
                  <td className="py-1 font-medium">{formatBRL(point.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
