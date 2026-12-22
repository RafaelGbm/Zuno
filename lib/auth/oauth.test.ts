import { describe, expect, it } from 'vitest';
import { NO_PROVIDERS, oauthErrorCode, oauthErrorMessage, parseEnabledProviders, safeNextPath } from './oauth';

describe('parseEnabledProviders', () => {
  it('lê o Google da resposta do Supabase', () => {
    const settings = { external: { google: true, apple: false, github: true, email: true }, disable_signup: true };
    expect(parseEnabledProviders(settings)).toEqual({ google: true });
  });

  it('resposta estranha vira nenhum provedor', () => {
    expect(parseEnabledProviders(null)).toEqual(NO_PROVIDERS);
    expect(parseEnabledProviders({ external: 'sim' })).toEqual(NO_PROVIDERS);
    expect(parseEnabledProviders({ external: {} })).toEqual(NO_PROVIDERS);
  });
});

describe('safeNextPath', () => {
  it('só aceita o painel e a tela Plano (nada de redirecionar para fora)', () => {
    expect(safeNextPath('/plano')).toBe('/plano');
    expect(safeNextPath(null)).toBe('/');
    expect(safeNextPath('https://exemplo.com')).toBe('/');
    expect(safeNextPath('//exemplo.com')).toBe('/');
    expect(safeNextPath('/historico')).toBe('/');
  });
});

describe('oauthErrorCode', () => {
  const none = { error: null, errorCode: null, description: null };

  it('cadastro desligado = conta não ligada ao app', () => {
    expect(oauthErrorCode({ ...none, error: 'access_denied', errorCode: 'signup_disabled' })).toBe('conta');
    expect(oauthErrorCode({ ...none, description: 'Signups not allowed for this instance' })).toBe('conta');
  });

  it('conta já ligada a outro usuário', () => {
    expect(oauthErrorCode({ ...none, errorCode: 'identity_already_exists' })).toBe('ja-ligada');
  });

  it('a pessoa cancelou no Google', () => {
    expect(oauthErrorCode({ ...none, error: 'access_denied' })).toBe('cancelado');
  });

  it('qualquer outra coisa é falha genérica', () => {
    expect(oauthErrorCode(none)).toBe('falhou');
    expect(oauthErrorCode({ ...none, error: 'server_error', description: 'Unable to exchange external code' })).toBe('falhou');
  });
});

describe('oauthErrorMessage', () => {
  it('mostra a mensagem dos códigos conhecidos e ignora o resto', () => {
    expect(oauthErrorMessage('conta')).toContain('tela Plano');
    expect(oauthErrorMessage('qualquer')).toBeNull();
    expect(oauthErrorMessage(null)).toBeNull();
  });
});
