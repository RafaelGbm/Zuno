import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { Cents, YearMonth } from './engine/types';

const brlWithCents = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const brlWhole = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Formata centavos em reais. Esconde ",00" por padrão: R$ 3.500 / R$ 1.234,56. */
export function formatBRL(cents: Cents, options: { alwaysShowCents?: boolean } = {}): string {
  const showCents = options.alwaysShowCents === true || cents % 100 !== 0;
  return (showCents ? brlWithCents : brlWhole).format(cents / 100);
}

/**
 * Converte texto digitado em reais para centavos.
 * Aceita "5000", "5.000", "5.000,00", "R$ 1.234,5" e "1234.56". Devolve null se inválido.
 */
export function parseBRL(input: string): Cents | null {
  const cleaned = input.replace(/R\$/gi, '').replace(/\s/g, '');
  if (cleaned === '') return null;

  let normalized: string;
  if (cleaned.includes(',')) {
    // Formato brasileiro: ponto é milhar, vírgula é decimal.
    if (!/^\d{1,3}(\.\d{3})*(,\d{0,2})?$|^\d+(,\d{0,2})?$/.test(cleaned)) return null;
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // "5.000" sem vírgula: pontos de milhar.
    normalized = cleaned.replace(/\./g, '');
  } else if (/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    normalized = cleaned;
  } else {
    return null;
  }

  const [whole = '0', fraction = ''] = normalized.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/** Formata uma fração como porcentagem: 0.0197 → "1,97%". */
export function formatPercent(fraction: number, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'percent',
    minimumFractionDigits: 0,
    maximumFractionDigits,
  }).format(fraction);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function yearMonthToDate(ym: YearMonth): Date {
  const [year, month] = ym.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, 1);
}

/** "2027-02" → "Fevereiro de 2027". */
export function formatMonthLong(ym: YearMonth): string {
  return capitalize(format(yearMonthToDate(ym), "MMMM 'de' yyyy", { locale: ptBR }));
}

/** "2027-02" → "fev/2027". */
export function formatMonthShort(ym: YearMonth): string {
  return format(yearMonthToDate(ym), 'MMM/yyyy', { locale: ptBR });
}

/** "2027-01-30" → "30/01/2027". */
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

/** Plural em pt-BR: singular entre 0 e 2 ("0,01 título", "1,5 cota"); plural no resto ("0 cotas", "2 cotas"). */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  const absolute = Math.abs(count);
  return absolute > 0 && absolute < 2 ? singular : plural;
}

/** 3 → "março". */
export function monthName(month: number): string {
  return format(new Date(2000, month - 1, 1), 'MMMM', { locale: ptBR });
}
