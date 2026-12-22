import { describe, expect, it } from 'vitest';
import { clampDay, closeDay, dueReminders, type ReminderSettings, type ReminderState } from './schedule';

const SETTINGS: ReminderSettings = { payday: 30, monthTurnDay: 25, paydayEnabled: true, closeEnabled: true };
const STATE: ReminderState = { salaryReceived: false, pendingCount: 0, trackedLabels: [] };

const kinds = (today: string, settings = SETTINGS, state = STATE) =>
  dueReminders(today, settings, state).map((reminder) => reminder.kind);

describe('dias', () => {
  it('dia do salário que não existe no mês vira o último dia', () => {
    expect(clampDay(30, 2027, 2)).toBe(28);
    expect(clampDay(30, 2028, 2)).toBe(29);
    expect(clampDay(10, 2027, 2)).toBe(10);
  });

  it('fechamento: véspera da virada (ou o último dia do mês)', () => {
    expect(closeDay(25, 2027, 1)).toBe(24);
    expect(closeDay(1, 2027, 2)).toBe(28);
    expect(closeDay(31, 2027, 2)).toBe(28);
  });
});

describe('dueReminders', () => {
  it('no dia do salário, se ele ainda não foi registrado', () => {
    const [reminder] = dueReminders('2027-01-30', SETTINGS, STATE);
    // Salário do dia 30 com virada no 25 conta para fevereiro.
    expect(reminder).toMatchObject({ kind: 'payday', month: '2027-02', url: '/' });
    expect(kinds('2027-01-30', SETTINGS, { ...STATE, salaryReceived: true })).toEqual([]);
    expect(kinds('2027-02-28')).toEqual(['payday']);
    expect(kinds('2027-01-29')).toEqual([]);
  });

  it('sem dia do salário ou com o lembrete desligado, nada', () => {
    expect(kinds('2027-01-30', { ...SETTINGS, payday: null })).toEqual([]);
    expect(kinds('2027-01-30', { ...SETTINGS, paydayEnabled: false })).toEqual([]);
  });

  it('na véspera da virada, só se houver pendência ou gasto acompanhado', () => {
    expect(kinds('2027-01-24')).toEqual([]);
    const [reminder] = dueReminders('2027-01-24', SETTINGS, {
      ...STATE,
      pendingCount: 2,
      trackedLabels: ['Lazer', 'Mercado'],
    });
    expect(reminder).toMatchObject({ kind: 'month_close', month: '2027-01', url: '/historico' });
    expect(reminder?.title).toBe('Fechar janeiro de 2027');
    expect(reminder?.body).toBe('Amanhã vira o mês. Falta: 2 itens pendentes no checklist e quanto gastou de Lazer e Mercado.');
    expect(kinds('2027-01-24', { ...SETTINGS, closeEnabled: false }, { ...STATE, pendingCount: 1 })).toEqual([]);
  });
});
