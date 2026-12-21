import type { Cents, IncomeKind } from '../engine/types';

/**
 * Origem de uma entrada de dinheiro, como interface plugável.
 * Hoje só existe a manual (botão "Recebi"). Uma integração futura (Open Finance, WhatsApp)
 * implementa a mesma interface e grava pelo mesmo caminho (`recordIncome`).
 */
export interface IncomeChannel {
  /** Identificador gravado em incomes.channel. */
  readonly id: 'manual' | (string & {});
  readonly label: string;
}

export const MANUAL_CHANNEL: IncomeChannel = { id: 'manual', label: 'Botão Recebi' };

/** Renda cadastrada no plano, como o "Recebi" precisa. */
export interface IncomeSourceOption {
  id: string;
  name: string;
  amount: Cents;
}

/** Valores especiais do campo "Origem" (os outros são ids de renda). */
export const RECEIVE_ALL = 'tudo';
export const RECEIVE_EXTRA = 'extra';

export interface ReceiveOption {
  value: string;
  label: string;
  hint: string;
  /** Valor pré-preenchido (null = a pessoa digita). */
  amount: Cents | null;
}

/**
 * Opções do "Recebi" a partir das rendas do plano: "Salário completo" (quando há mais de
 * uma renda), cada renda separada e "Renda extra".
 */
export function receiveOptions(sources: readonly IncomeSourceOption[]): ReceiveOption[] {
  const options: ReceiveOption[] = [];
  if (sources.length > 1) {
    options.push({
      value: RECEIVE_ALL,
      label: 'Salário completo',
      hint: sources.map((source) => source.name).join(' + '),
      amount: sources.reduce((sum, source) => sum + source.amount, 0),
    });
  }
  for (const source of sources) {
    options.push({
      value: source.id,
      label: source.name,
      hint: sources.length > 1 ? 'Só essa renda' : 'Renda do mês',
      amount: source.amount,
    });
  }
  options.push({ value: RECEIVE_EXTRA, label: 'Renda extra', hint: 'Acelera a meta da vez', amount: null });
  return options;
}

export interface ResolvedIncomeOrigin {
  kind: IncomeKind;
  label: string;
  sourceId: string | null;
}

/** Converte a escolha do formulário em tipo, nome e renda de origem. Null se não existir. */
export function resolveReceiveChoice(
  value: string,
  sources: readonly IncomeSourceOption[],
): ResolvedIncomeOrigin | null {
  if (value === RECEIVE_EXTRA) return { kind: 'extra', label: 'Renda extra', sourceId: null };
  if (value === RECEIVE_ALL) {
    return sources.length > 1 ? { kind: 'salary', label: 'Salário completo', sourceId: null } : null;
  }
  const source = sources.find((item) => item.id === value);
  return source ? { kind: 'salary', label: source.name, sourceId: source.id } : null;
}
