import { referenceMonthFor } from '../engine/calendar';
import type { YearMonth } from '../engine/types';
import { formatMonthLong } from '../format';

/*
 * Quais lembretes mandar hoje. Puro: o dia de hoje e o estado do plano entram por
 * parâmetro; quem envia é a rota do agendador.
 */

export type ReminderKind = 'payday' | 'month_close';

export interface ReminderSettings {
  /** Dia do salário (null = não informado: sem lembrete do salário). */
  payday: number | null;
  monthTurnDay: number;
  paydayEnabled: boolean;
  closeEnabled: boolean;
}

export interface ReminderState {
  /** Se o salário do mês de referência de hoje já foi registrado no "Recebi". */
  salaryReceived: boolean;
  /** Transferências pendentes do mês de referência de hoje. */
  pendingCount: number;
  /** Gastos acompanhados (para pedir o gasto real no fechamento). */
  trackedLabels: readonly string[];
}

export interface Reminder {
  kind: ReminderKind;
  /** Mês de referência a que o lembrete se refere (evita mandar duas vezes). */
  month: YearMonth;
  title: string;
  body: string;
  url: string;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Dia do mês ajustado ao tamanho do mês (31 em fevereiro vira o último dia). */
export function clampDay(day: number, year: number, month: number): number {
  return Math.min(day, daysInMonth(year, month));
}

/** Último dia antes da virada (virada no dia 1 ou depois do fim do mês: o último dia). */
export function closeDay(monthTurnDay: number, year: number, month: number): number {
  const last = daysInMonth(year, month);
  return monthTurnDay <= 1 || monthTurnDay - 1 > last ? last : monthTurnDay - 1;
}

/** "Lazer", "Lazer e Mercado", "Lazer, Mercado e Delivery". */
function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} e ${labels.at(-1)}`;
}

export function dueReminders(todayIso: string, settings: ReminderSettings, state: ReminderState): Reminder[] {
  const [year, month, day] = todayIso.split('-').map(Number) as [number, number, number];
  const reference = referenceMonthFor(todayIso, settings.monthTurnDay);
  const reminders: Reminder[] = [];

  if (
    settings.paydayEnabled &&
    settings.payday !== null &&
    day === clampDay(settings.payday, year, month) &&
    !state.salaryReceived
  ) {
    reminders.push({
      kind: 'payday',
      month: reference,
      title: 'Dia do salário',
      body: 'Já caiu? Toque em Recebi para ver a divisão e as dicas do mês.',
      url: '/',
    });
  }

  const hasSomethingToClose = state.pendingCount > 0 || state.trackedLabels.length > 0;
  if (settings.closeEnabled && day === closeDay(settings.monthTurnDay, year, month) && hasSomethingToClose) {
    const parts: string[] = [];
    if (state.pendingCount > 0) {
      parts.push(`${state.pendingCount} ${state.pendingCount === 1 ? 'item pendente' : 'itens pendentes'} no checklist`);
    }
    if (state.trackedLabels.length > 0) parts.push(`quanto gastou de ${joinLabels(state.trackedLabels)}`);
    reminders.push({
      kind: 'month_close',
      month: reference,
      title: `Fechar ${formatMonthLong(reference).toLowerCase()}`,
      body: `Amanhã vira o mês. Falta: ${parts.join(' e ')}.`,
      url: '/historico',
    });
  }

  return reminders;
}
