'use client';

import { cn } from 'cn';
import * as React from 'react';
import { Input } from './input';

type MoneyInputProps = Omit<React.ComponentProps<typeof Input>, 'type' | 'inputMode'>;

/** Campo de valor em reais: teclado numérico no celular e prefixo "R$". */
export function MoneyInput({ className, ...props }: MoneyInputProps) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">R$</span>
      <Input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className={cn('pl-10 tabular-nums', className)}
        {...props}
      />
    </div>
  );
}
