'use client';

import { CircleCheck, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useMediaQuery } from '@/hooks/use-media-query';
import { reportBalances } from '@/lib/actions/tracking';
import { todayIso } from '@/lib/dates';
import { formatBRL, formatDate, parseBRL, pluralize } from '@/lib/format';
import { centsToInput } from '@/lib/money-text';
import { parseDecimal } from '@/lib/plan/form';
import type { BalanceFormView, LastReport } from '@/lib/tracking/view';

/*
 * "Atualizar saldos": a pessoa olha o banco e a corretora e informa quanto tem de verdade.
 * Só o que mudou é gravado; a diferença vira o rendimento (ou o que mudou fora do app).
 */

const quantityFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 6, useGrouping: false });

function signedBRL(cents: number): string {
  return `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${formatBRL(Math.abs(cents))}`;
}

function LastReportText({ report, unit }: { report: LastReport | null; unit?: string }) {
  if (!report) return null;
  const date = formatDate(todayIso(new Date(report.at)));
  const change =
    unit === undefined
      ? signedBRL(Math.round(report.sincePrevious))
      : `${report.sincePrevious >= 0 ? '+' : '−'}${quantityFormat.format(Math.abs(report.sincePrevious))} ${pluralize(Math.abs(report.sincePrevious), unit)}`;
  return (
    <span className="text-xs text-muted-foreground tabular-nums">
      Informado em {date} ({change})
    </span>
  );
}

type Result = { status: 'idle' } | { status: 'error'; message: string } | { status: 'done'; difference: number; count: number };

export function BalancesSheet({ form }: { form: BalanceFormView }) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const isDesktop = useMediaQuery('(min-width: 640px)');

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setRound((value) => value + 1);
      }}
    >
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">
          <RefreshCw aria-hidden />
          Atualizar saldos
        </Button>
      </SheetTrigger>
      <SheetContent
        side={isDesktop ? 'right' : 'bottom'}
        className={cn('gap-0 overflow-y-auto border-border bg-card p-0', isDesktop ? 'w-full sm:max-w-md' : 'max-h-[92dvh] rounded-t-2xl')}
      >
        <BalancesForm key={round} form={form} onClose={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

function BalancesForm({ form, onClose }: { form: BalanceFormView; onClose: () => void }) {
  const [emergency, setEmergency] = useState(centsToInput(form.emergency.current));
  const [goals, setGoals] = useState<Record<string, string>>(
    Object.fromEntries(form.goals.map((goal) => [goal.id, centsToInput(goal.current)])),
  );
  const [parts, setParts] = useState<Record<string, string>>(
    Object.fromEntries(form.portfolio.map((part) => [part.slot, quantityFormat.format(part.current)])),
  );
  const [result, setResult] = useState<Result>({ status: 'idle' });
  const [isPending, startTransition] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const reports: unknown[] = [];
    let difference = 0;

    const emergencyValue = parseBRL(emergency);
    if (emergencyValue === null) return setResult({ status: 'error', message: 'Confira o saldo da reserva.' });
    if (emergencyValue !== form.emergency.current) {
      reports.push({ target: 'emergency_fund', amount: emergencyValue });
      difference += emergencyValue - form.emergency.current;
    }
    for (const goal of form.goals) {
      const value = parseBRL(goals[goal.id] ?? '');
      if (value === null) return setResult({ status: 'error', message: `Confira o saldo de ${goal.name}.` });
      if (value !== goal.current) {
        reports.push({ target: 'goal', goalId: goal.id, amount: value });
        difference += value - goal.current;
      }
    }
    for (const part of form.portfolio) {
      const value = parseDecimal(parts[part.slot] ?? '');
      if (value === undefined) return setResult({ status: 'error', message: `Confira a quantidade de ${part.ticker}.` });
      if (Math.abs(value - part.current) > 1e-9) reports.push({ target: 'portfolio', slot: part.slot, quantity: value });
    }

    if (reports.length === 0) return setResult({ status: 'error', message: 'Nada mudou: os saldos já estão iguais aos do app.' });
    startTransition(async () => {
      const response = await reportBalances(reports);
      setResult(response.ok ? { status: 'done', difference, count: reports.length } : { status: 'error', message: response.error });
    });
  };

  if (result.status === 'done') {
    return (
      <div className="flex flex-col gap-4 p-5">
        <SheetHeader className="p-0">
          <SheetTitle className="flex items-center gap-2 text-lg">
            <CircleCheck className="size-5 text-primary" aria-hidden />
            Saldos atualizados
          </SheetTitle>
          <SheetDescription>
            {result.count} {pluralize(result.count, 'saldo')} {result.count === 1 ? 'gravado' : 'gravados'}. As previsões já usam os valores novos.
          </SheetDescription>
        </SheetHeader>
        {result.difference !== 0 && (
          <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm tabular-nums">
            Diferença na reserva e nas metas:{' '}
            <span className={cn('font-semibold', result.difference > 0 && 'text-primary')}>{signedBRL(result.difference)}</span>
            {result.difference > 0 ? ' de rendimento.' : '. Se você usou ou resgatou esse dinheiro, está certo assim.'}
          </p>
        )}
        <Button size="lg" onClick={onClose}>
          Fechar
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col">
      <SheetHeader className="px-5 pt-5 pb-2">
        <SheetTitle className="text-lg">Atualizar saldos</SheetTitle>
        <SheetDescription>
          Olhe o banco e a corretora e informe quanto tem hoje. A diferença para o que o app calculou é o rendimento.
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-5 px-5 py-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="saldo-reserva">Reserva de emergência</Label>
          <MoneyInput id="saldo-reserva" value={emergency} onChange={(event) => setEmergency(event.target.value)} className="h-11" />
          <LastReportText report={form.emergency.lastReport} />
        </div>

        {form.goals.length > 0 && (
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-1 text-sm font-medium">Metas</legend>
            {form.goals.map((goal) => (
              <div key={goal.id} className="flex flex-col gap-2">
                <Label htmlFor={`saldo-${goal.id}`} className="font-normal">
                  {goal.name}
                </Label>
                <MoneyInput
                  id={`saldo-${goal.id}`}
                  value={goals[goal.id] ?? ''}
                  onChange={(event) => setGoals((current) => ({ ...current, [goal.id]: event.target.value }))}
                  className="h-11"
                />
                <LastReportText report={goal.lastReport} />
              </div>
            ))}
            <p className="-mt-2 text-xs text-muted-foreground">Usou o dinheiro de uma meta concluída? Informe o saldo que sobrou (pode ser zero).</p>
          </fieldset>
        )}

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 text-sm font-medium">Carteira (quantidade)</legend>
          {form.portfolio.map((part) => (
            <div key={part.slot} className="flex flex-col gap-2">
              <Label htmlFor={`saldo-${part.slot}`} className="font-normal">
                {part.label} <span className="text-muted-foreground">{part.ticker}</span>
              </Label>
              <div className="relative">
                <Input
                  id={`saldo-${part.slot}`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={parts[part.slot] ?? ''}
                  onChange={(event) => setParts((current) => ({ ...current, [part.slot]: event.target.value }))}
                  className="h-11 pr-16 tabular-nums"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                  {pluralize(2, part.unitLabel)}
                </span>
              </div>
              <LastReportText report={part.lastReport} unit={part.unitLabel} />
            </div>
          ))}
        </fieldset>

        {result.status === 'error' && (
          <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {result.message}
          </p>
        )}
      </div>

      <div className="sticky bottom-0 border-t border-border bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button type="submit" size="xl" className="w-full font-semibold" disabled={isPending}>
          {isPending && <LoaderCircle className="animate-spin" aria-hidden />}
          Salvar saldos
        </Button>
      </div>
    </form>
  );
}
