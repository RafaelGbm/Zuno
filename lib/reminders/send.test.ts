import { describe, expect, it } from 'vitest';
import { toPayload, vapidFromEnv } from './send';

describe('envio dos lembretes', () => {
  it('sem as três variáveis VAPID, o push fica desligado', () => {
    expect(vapidFromEnv({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' })).toBeNull();
    expect(
      vapidFromEnv({
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: ' pub ',
        VAPID_PRIVATE_KEY: 'priv',
        VAPID_SUBJECT: 'mailto:contato@exemplo.com',
      }),
    ).toEqual({ publicKey: 'pub', privateKey: 'priv', subject: 'mailto:contato@exemplo.com' });
  });

  it('a notificação leva título, texto, link e uma tag por tipo e mês', () => {
    expect(toPayload({ kind: 'payday', month: '2027-02', title: 'Dia do salário', body: 'Já caiu?', url: '/' })).toEqual({
      title: 'Dia do salário',
      body: 'Já caiu?',
      url: '/',
      tag: 'payday:2027-02',
    });
  });
});
