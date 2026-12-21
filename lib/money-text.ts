import type { Cents } from './engine/types';

/** Centavos → texto editável: 500000 → "5.000,00". */
export function centsToInput(cents: Cents | null): string {
  if (cents === null) return '';
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
}
