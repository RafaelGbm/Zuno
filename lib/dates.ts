/** Datas "de agora" no fuso de São Paulo. Fica fora do motor, que é puro. */

export const APP_TIME_ZONE = 'America/Sao_Paulo';

/** Hoje em São Paulo, no formato YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Hora atual (0–23) em São Paulo. */
export function currentHour(now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: APP_TIME_ZONE, hour: 'numeric', hourCycle: 'h23' }).format(
    now,
  );
  return Number(hour);
}

export function greeting(now: Date = new Date()): string {
  const hour = currentHour(now);
  if (hour < 5) return 'Boa noite';
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}
