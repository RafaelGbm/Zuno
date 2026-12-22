import { z } from 'zod';

/*
 * Login com Google (OAuth do Supabase). Puro: sem rede nem cookies.
 * O cadastro público fica desligado, então uma conta só entra se já estiver ligada ao
 * usuário do app: pelo mesmo e-mail (o Supabase liga sozinho) ou conectada na tela Plano.
 */

export const OAUTH_PROVIDERS = ['google'] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];
export const oauthProviderSchema = z.enum(OAUTH_PROVIDERS);

export const PROVIDER_NAME: Record<OAuthProvider, string> = { google: 'Google' };

export type EnabledProviders = Record<OAuthProvider, boolean>;
export const NO_PROVIDERS: EnabledProviders = { google: false };

const settingsSchema = z.object({
  external: z.object({ google: z.boolean().optional() }),
});

/** Lê a resposta de `/auth/v1/settings` do Supabase. Resposta estranha = nenhum provedor. */
export function parseEnabledProviders(settings: unknown): EnabledProviders {
  const parsed = settingsSchema.safeParse(settings);
  if (!parsed.success) return NO_PROVIDERS;
  return { google: parsed.data.external.google === true };
}

/** Para onde a volta do provedor leva: o painel (login) ou a tela Plano (conectar conta). */
export type OAuthNext = '/' | '/plano';

export function safeNextPath(next: string | null): OAuthNext {
  return next === '/plano' ? '/plano' : '/';
}

export const OAUTH_ERRORS = ['conta', 'cancelado', 'ja-ligada', 'falhou'] as const;
export type OAuthErrorCode = (typeof OAUTH_ERRORS)[number];

/** Traduz o erro que o Supabase (ou o provedor) devolve na volta para um código nosso. */
export function oauthErrorCode(error: {
  error: string | null;
  errorCode: string | null;
  description: string | null;
}): OAuthErrorCode {
  const description = error.description?.toLowerCase() ?? '';
  if (error.errorCode === 'signup_disabled' || description.includes('signups not allowed')) return 'conta';
  if (error.errorCode === 'identity_already_exists' || description.includes('already linked')) return 'ja-ligada';
  if (error.error === 'access_denied' || error.errorCode === 'access_denied') return 'cancelado';
  return 'falhou';
}

const ERROR_MESSAGES: Record<OAuthErrorCode, string> = {
  conta: 'Essa conta não está ligada ao Zuno. Entre com e-mail e senha e conecte a conta na tela Plano.',
  cancelado: 'Login cancelado. Tente de novo quando quiser.',
  'ja-ligada': 'Essa conta já está ligada a outro usuário.',
  falhou: 'Não consegui entrar com essa conta agora. Tente de novo.',
};

/** Mensagem do erro vindo na URL (`?erro=`). Null para valor ausente ou desconhecido. */
export function oauthErrorMessage(code: string | null | undefined): string | null {
  return code && (OAUTH_ERRORS as readonly string[]).includes(code) ? ERROR_MESSAGES[code as OAuthErrorCode] : null;
}
