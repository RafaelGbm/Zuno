'use client';

import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Meter } from '@/components/ui/meter';
import { MoneyInput } from '@/components/ui/money-input';
import { saveSpending } from '@/lib/actions/tracking';
import type { YearMonth } from '@/lib/engine/types';
import { formatBRL, formatPercent, parseBRL } from '@/lib/format';
import { centsToInput } from '@/lib/money-text';
import type { SpendingItem } from '@/lib/tracking/view';

/** Lista dos gastos acompanhados: planejado, quanto gastou de verdade e o que sobra. */
export function SpendingList({ items, month }: { items: SpendingItem[]; month: YearMonth }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {items.map((item) => (
        <SpendingRow key={item.ruleId} item={item} month={month} />
      ))}
    </ul>
  );
}

function SpendingRow({ item, month }: { item: SpendingItem; month: YearMonth }) {
  const saved = item.actual === null ? '' : centsToInput(item.actual);
  const [text, setText] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const dirty = text.trim() !== saved;
  const inputId = `gasto-${item.ruleId}`;

  const save = () => {
    const amount = text.trim() === '' ? null : parseBRL(text);
    if (text.trim() !== '' && amount === null) return setError('Valor inválido.');
    setError(null);
    startTransition(async () => {
      const result = await saveSpending({ ruleId: item.ruleId, month, amount });
      if (!result.ok) setError(result.error);
    });
  };

  const check = item.check;
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={inputId} className="font-medium">
          {item.label}
        </label>
        <span className="text-sm text-muted-foreground tabular-nums">planejado {formatBRL(item.planned)}</span>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="flex-1">
          <MoneyInput
            id={inputId}
            value={text}
            placeholder="Quanto gastou?"
            onChange={(event) => setText(event.target.value)}
            aria-invalid={Boolean(error)}
            className="h-10"
          />
        </div>
        <Button type="submit" variant={dirty ? 'default' : 'outline'} className="h-10" disabled={!dirty || isPending}>
          {isPending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Check aria-hidden />}
          Salvar
        </Button>
      </form>

      {check && (
        <>
          <Meter
            value={Math.min(check.actual, check.planned)}
            max={Math.max(check.planned, 1)}
            label={`Gasto de ${item.label}`}
            valueText={`${formatBRL(check.actual)} de ${formatBRL(check.planned)}`}
          />
          <p className="text-xs text-muted-foreground tabular-nums">
            {check.status === 'over' ? (
              <span className="text-foreground">
                Passou {formatBRL(check.over)} do planejado. Acontece: vale ficar de olho ou ajustar o valor no plano.
              </span>
            ) : check.left > 0 ? (
              <>
                {formatPercent(check.planned > 0 ? check.actual / check.planned : 0, 0)} do planejado · ainda cabem{' '}
                {formatBRL(check.left)}
              </>
            ) : (
              'Exatamente o planejado.'
            )}
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </li>
  );
}
