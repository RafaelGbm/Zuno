'use client';

import { cn } from 'cn';
import { useId } from 'react';
import { Checkbox } from '@/components/ui/checkbox';

interface ChecklistItemProps {
  instruction: string;
  reason: string;
  checked: boolean;
  disabled?: boolean;
  /** Etiqueta curta à direita, ex.: o mês de uma pendência antiga. */
  tag?: string;
  onCheckedChange: (checked: boolean) => void;
}

/** Uma transferência do checklist: área de toque grande, instrução em destaque e o porquê abaixo. */
export function ChecklistItem({ instruction, reason, checked, disabled, tag, onCheckedChange }: ChecklistItemProps) {
  const id = useId();
  return (
    <li>
      <label
        htmlFor={id}
        className={cn(
          'flex min-h-14 cursor-pointer items-start gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-muted/60',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <Checkbox
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(value) => onCheckedChange(value === true)}
          className="mt-0.5 size-5"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn('leading-snug tabular-nums', checked && 'text-muted-foreground line-through')}>
            {instruction}
          </span>
          <span className="text-xs leading-snug text-muted-foreground">{reason}</span>
        </span>
        {tag && (
          <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{tag}</span>
        )}
      </label>
    </li>
  );
}
