import { timingSafeEqual } from 'node:crypto';
import { getDb } from '@/lib/db/client';
import { todayIso } from '@/lib/dates';
import { sendDueReminders, vapidFromEnv } from '@/lib/reminders/send';

/*
 * Rota do agendador: manda os lembretes do dia. Chame uma vez por dia (ex.: Vercel Cron às
 * 9h de Brasília) com o cabeçalho `Authorization: Bearer <CRON_SECRET>`. Fica fora do
 * proxy de login; a proteção é o segredo.
 */

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  const vapid = vapidFromEnv();
  if (!vapid) {
    return Response.json({ error: 'Push não configurado: defina as chaves VAPID no ambiente.' }, { status: 503 });
  }

  const summary = await sendDueReminders(getDb(), { today: todayIso(), vapid });
  return Response.json(summary);
}
