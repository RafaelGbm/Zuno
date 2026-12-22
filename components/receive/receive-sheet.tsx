'use client';

import { Banknote, CircleCheck, Info, LoaderCircle, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { useActionState, useState, useTransition } from 'react';
import { ChecklistItem } from '@/components/checklist-item';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useMediaQuery } from '@/hooks/use-media-query';
import { deleteIncome, setAllocationDone } from '@/lib/actions/allocations';
import { receiveIncome, type ReceivedItem, type ReceiveState } from '@/lib/actions/receive';
import { addMonths, referenceMonthFor } from '@/lib/engine/calendar';
import type { YearMonth } from '@/lib/engine/types';
import { formatBRL, formatMonthLong } from '@/lib/format';
import { RECEIVE_EXTRA, type ReceiveOption } from '@/lib/income/sources';
import { centsToInput } from '@/lib/money-text';

export interface ReceiveDefaults {
  today: string;
  turnDay: number;
  /** Origens possíveis, montadas a partir das rendas do plano. */
  options: ReceiveOption[];
}

/** Botão principal "Recebi" + painel com o formulário e, depois, o checklist da divisão. */
export function ReceiveSheet({ defaults }: { defaults: ReceiveDefaults }) {
  const [open, setOpen] = useState(false);
  const [flowKey, setFlowKey] = useState(0);
  const isDesktop = useMediaQuery('(min-width: 640px)');

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    // Ao fechar, a próxima abertura começa do zero.
    if (!next) setFlowKey((key) => key + 1);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button size="xl" className="w-full font-semibold sm:w-auto" data-tour="recebi">
          <Banknote aria-hidden />
          Recebi
        </Button>
      </SheetTrigger>
      <SheetContent
        side={isDesktop ? 'right' : 'bottom'}
        className={cn(
          'gap-0 overflow-y-auto border-border bg-card p-0',
          isDesktop ? 'w-full sm:max-w-md' : 'max-h-[92dvh] rounded-t-2xl',
        )}
      >
        <ReceiveFlow key={flowKey} defaults={defaults} onClose={() => handleOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

function ReceiveFlow({ defaults, onClose }: { defaults: ReceiveDefaults; onClose: () => void }) {
  const [state, formAction, isPending] = useActionState<ReceiveState, FormData>(receiveIncome, { status: 'idle' });

  if (state.status === 'success') return <ReceiveResult result={state} onClose={onClose} />;
  return <ReceiveForm defaults={defaults} state={state} formAction={formAction} isPending={isPending} />;
}

function safeReferenceMonth(date: string, turnDay: number, fallback: YearMonth): YearMonth {
  try {
    return referenceMonthFor(date, turnDay);
  } catch {
    return fallback;
  }
}

function ReceiveForm({
  defaults,
  state,
  formAction,
  isPending,
}: {
  defaults: ReceiveDefaults;
  state: ReceiveState;
  formAction: (formData: FormData) => void;
  isPending: boolean;
}) {
  const todayMonth = defaults.today.slice(0, 7);
  const [origin, setOrigin] = useState(defaults.options[0]?.value ?? RECEIVE_EXTRA);
  const [amount, setAmount] = useState(centsToInput(defaults.options[0]?.amount ?? null));
  const [receivedOn, setReceivedOn] = useState(defaults.today);
  const [monthOverride, setMonthOverride] = useState<YearMonth | null>(null);

  const autoMonth = safeReferenceMonth(receivedOn, defaults.turnDay, todayMonth);
  const referenceMonth = monthOverride ?? autoMonth;
  const monthOptions = [...new Set([addMonths(autoMonth, -1), autoMonth, addMonths(autoMonth, 1), referenceMonth])].sort();
  const errors = state.status === 'error' ? state.fieldErrors : {};

  const chooseOrigin = (next: ReceiveOption) => {
    setOrigin(next.value);
    setAmount(centsToInput(next.amount));
  };

  return (
    <form action={formAction} className="flex flex-col">
      <SheetHeader className="px-5 pt-5 pb-2">
        <SheetTitle className="text-lg">Recebi</SheetTitle>
        <SheetDescription>Registre a entrada e veja para onde vai cada real.</SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-5 px-5 py-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Origem</legend>
          <div role="radiogroup" aria-label="Origem" className="grid grid-cols-2 gap-2">
            {defaults.options.map((option) => {
              const selected = option.value === origin;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => chooseOrigin(option)}
                  className={cn(
                    'flex min-h-14 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors',
                    selected
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-background text-muted-foreground hover:border-input hover:text-foreground',
                  )}
                >
                  <span className="text-sm font-medium">{option.label}</span>
                  <span className="text-xs text-muted-foreground">{option.hint}</span>
                </button>
              );
            })}
          </div>
          <input type="hidden" name="origin" value={origin} />
          {errors.origin && <FieldError>{errors.origin}</FieldError>}
        </fieldset>

        <div className="flex flex-col gap-2">
          <Label htmlFor="receive-amount">Valor</Label>
          <MoneyInput
            id="receive-amount"
            name="amount"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0,00"
            aria-invalid={Boolean(errors.amount)}
            className="h-12 text-lg"
            autoFocus={origin === RECEIVE_EXTRA}
          />
          {errors.amount && <FieldError>{errors.amount}</FieldError>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="receive-date">Data</Label>
            <Input
              id="receive-date"
              name="receivedOn"
              type="date"
              value={receivedOn}
              max={defaults.today}
              onChange={(event) => setReceivedOn(event.target.value)}
              aria-invalid={Boolean(errors.receivedOn)}
              className="h-11"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="receive-month">Conta para</Label>
            <select
              id="receive-month"
              name="referenceMonth"
              value={referenceMonth}
              onChange={(event) => setMonthOverride(event.target.value)}
              aria-invalid={Boolean(errors.referenceMonth)}
              className="h-11 rounded-lg border border-input bg-input/30 px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {monthOptions.map((month) => (
                <option key={month} value={month}>
                  {formatMonthLong(month)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {(errors.receivedOn || errors.referenceMonth) && (
          <FieldError>{errors.receivedOn ?? errors.referenceMonth}</FieldError>
        )}
        <p className="-mt-2 text-xs text-muted-foreground">
          Entradas a partir do dia {defaults.turnDay} contam para o mês seguinte.
        </p>

        {state.status === 'error' && !Object.keys(state.fieldErrors).length && (
          <FieldError>{state.message}</FieldError>
        )}
      </div>

      <div className="sticky bottom-0 border-t border-border bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button type="submit" size="xl" className="w-full font-semibold" disabled={isPending}>
          {isPending ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
          {isPending ? 'Dividindo…' : 'Dividir o dinheiro'}
        </Button>
      </div>
    </form>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
      <TriangleAlert className="size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

function ReceiveResult({
  result,
  onClose,
}: {
  result: Extract<ReceiveState, { status: 'success' }>;
  onClose: () => void;
}) {
  const [items, setItems] = useState<ReceivedItem[]>(result.items);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const doneCount = items.filter((item) => item.status === 'done').length;

  const toggle = (id: string, done: boolean) => {
    const status = done ? 'done' : 'pending';
    setItems((current) => current.map((item) => (item.id === id ? { ...item, status } : item)));
    startTransition(async () => {
      const response = await setAllocationDone(id, done);
      if (!response.ok) {
        setItems((current) =>
          current.map((item) => (item.id === id ? { ...item, status: done ? 'pending' : 'done' } : item)),
        );
        setError(response.error);
      }
    });
  };

  const undo = () => {
    if (!confirmUndo) {
      setConfirmUndo(true);
      return;
    }
    startTransition(async () => {
      const response = await deleteIncome(result.incomeId);
      if (response.ok) onClose();
      else setError(response.error);
    });
  };

  return (
    <div className="flex flex-col">
      <SheetHeader className="px-5 pt-5 pb-2">
        <SheetTitle className="text-lg tabular-nums">Divisão de {formatBRL(result.amount)}</SheetTitle>
        <SheetDescription>
          {result.label} · conta para {formatMonthLong(result.referenceMonth).toLowerCase()}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-3 px-5 pt-2">
        {result.completedGoals.map((name) => (
          <p key={name} className="flex items-start gap-2 rounded-xl bg-primary/10 px-3 py-2.5 text-sm text-foreground">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            Meta {name} concluída! A sobra já foi para a próxima.
          </p>
        ))}
        {result.notes.map((note) => {
          const alert = note.startsWith('Faltou');
          return (
            <p
              key={note}
              className={cn(
                'flex items-start gap-2 text-sm',
                alert ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {alert ? (
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              )}
              {note}
            </p>
          );
        })}
      </div>

      <div className="px-2 py-3">
        <p className="px-3 pb-1 text-xs text-muted-foreground">
          Marque cada transferência quando fizer. {doneCount}/{items.length} feitas.
        </p>
        <ul className="flex flex-col">
          {items.map((item) => (
            <ChecklistItem
              key={item.id}
              instruction={item.instruction}
              reason={item.reason}
              checked={item.status === 'done'}
              onCheckedChange={(checked) => toggle(item.id, checked)}
            />
          ))}
        </ul>
        {error && <p className="px-3 text-sm text-destructive">{error}</p>}
      </div>

      <div className="sticky bottom-0 flex flex-col gap-2 border-t border-border bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button size="xl" className="w-full font-semibold" onClick={onClose}>
          Pronto
        </Button>
        <Button variant="ghost" className="text-muted-foreground" onClick={undo} disabled={isPending}>
          {confirmUndo ? 'Toque de novo para apagar esta entrada e a divisão' : 'Desfazer esta entrada'}
        </Button>
      </div>
    </div>
  );
}
