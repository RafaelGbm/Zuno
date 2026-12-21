'use client';

import { ArrowDown, ArrowUp, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';

/** Mensagem de erro de um campo ou bloco. */
export function FieldError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm text-destructive">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Aviso geral no topo de um bloco (erro que não é de um campo só). */
export function FormAlert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2">
      <FieldError>{children}</FieldError>
    </div>
  );
}

interface FieldProps {
  label: string;
  hint?: React.ReactNode;
  error?: string;
  className?: string;
  children: (ids: { inputId: string; describedBy: string | undefined; invalid: boolean }) => React.ReactNode;
}

/** Rótulo + campo + dica + erro, com os ids de acessibilidade ligados. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={inputId}>{label}</Label>
      {children({ inputId, describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: React.ReactNode;
  placeholder?: string;
  className?: string;
}

export function MoneyField({ label, value, onChange, error, hint, placeholder = '0,00', className }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ inputId, describedBy, invalid }) => (
        <MoneyInput
          id={inputId}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="h-11"
        />
      )}
    </Field>
  );
}

export function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  placeholder,
  className,
  maxLength = 40,
}: TextFieldProps & { maxLength?: number }) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ inputId, describedBy, invalid }) => (
        <Input
          id={inputId}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="h-11"
        />
      )}
    </Field>
  );
}

/** Campo numérico com sufixo ("%", "% a.m."...). Teclado decimal no celular. */
export function SuffixField({
  label,
  value,
  onChange,
  error,
  hint,
  placeholder,
  className,
  suffix,
  inputMode = 'decimal',
}: TextFieldProps & { suffix: string; inputMode?: 'decimal' | 'numeric' }) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ inputId, describedBy, invalid }) => (
        <div className="relative">
          <Input
            id={inputId}
            type="text"
            inputMode={inputMode}
            autoComplete="off"
            value={value}
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className="h-11 pr-16 tabular-nums"
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
            {suffix}
          </span>
        </div>
      )}
    </Field>
  );
}

/** Campo de mês do navegador ("YYYY-MM"). */
export function MonthField({ label, value, onChange, error, hint, className }: Omit<TextFieldProps, 'placeholder'>) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ inputId, describedBy, invalid }) => (
        <Input
          id={inputId}
          type="month"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="h-11"
        />
      )}
    </Field>
  );
}

/** Lista de opções nativa (abre o seletor do sistema no celular). Vazio = nada escolhido. */
export function SelectField({
  label,
  value,
  onChange,
  error,
  hint,
  className,
  placeholder = 'Escolha',
  options,
}: Omit<TextFieldProps, 'placeholder'> & { placeholder?: string; options: ReadonlyArray<{ value: string; label: string }> }) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ inputId, describedBy, invalid }) => (
        <select
          id={inputId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className={cn(
            'h-11 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-base outline-none transition-colors md:text-sm dark:bg-input/30',
            'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
            'aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50',
            value === '' && 'text-muted-foreground',
          )}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value} className="bg-popover text-foreground">
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  className?: string;
}

/** Escolha entre poucas opções, como botões lado a lado. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-xl border bg-background p-1', className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-9 flex-1 rounded-lg px-3 text-sm transition-colors',
              selected ? 'bg-primary/15 font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

interface ItemControlsProps {
  name: string;
  index: number;
  count: number;
  onMove?: (from: number, to: number) => void;
  onRemove?: () => void;
}

/** Subir, descer e remover um item de lista. */
export function ItemControls({ name, index, count, onMove, onRemove }: ItemControlsProps) {
  return (
    <div className="flex shrink-0 items-center">
      {onMove && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            onClick={() => onMove(index, index - 1)}
            disabled={index === 0}
            aria-label={`Subir ${name}`}
            className="text-muted-foreground"
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            onClick={() => onMove(index, index + 1)}
            disabled={index === count - 1}
            aria-label={`Descer ${name}`}
            className="text-muted-foreground"
          >
            <ArrowDown aria-hidden />
          </Button>
        </>
      )}
      {onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          onClick={onRemove}
          aria-label={`Remover ${name}`}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 aria-hidden />
        </Button>
      )}
    </div>
  );
}

/** Move um item da lista de posição (imutável). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return [...list];
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  if (item !== undefined) copy.splice(to, 0, item);
  return copy;
}

/** Linha "rótulo ........ valor" para resumos. */
export function SummaryRow({ label, value, strong = false, tone }: { label: string; value: string; strong?: boolean; tone?: 'positive' | 'negative' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          strong && 'font-semibold',
          tone === 'positive' && 'text-primary',
          tone === 'negative' && 'text-destructive',
        )}
      >
        {value}
      </span>
    </div>
  );
}
