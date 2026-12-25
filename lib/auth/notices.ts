import { oauthErrorMessage } from './oauth';

/*
 * Avisos da tela de login que chegam pela URL: `?erro=` (vermelho) depois de um link ou do
 * Google, e `?aviso=` (verde) depois de uma ação que termina no login.
 */

export interface LoginNotice {
  tone: 'error' | 'success';
  text: string;
}

const ERRORS: Record<string, string> = {
  'link-invalido': 'Esse link expirou ou já foi usado. Peça outro e abra o mais recente.',
};

const SUCCESS: Record<string, string> = {
  'conta-excluida': 'Sua conta e todos os seus dados foram excluídos.',
  'senha-alterada': 'Senha alterada. Entre com a nova senha.',
};

export function loginNotice(params: { erro: string | null; aviso: string | null }): LoginNotice | null {
  const { erro, aviso } = params;
  if (erro) {
    const text = ERRORS[erro] ?? oauthErrorMessage(erro);
    if (text) return { tone: 'error', text };
  }
  if (aviso && SUCCESS[aviso]) return { tone: 'success', text: SUCCESS[aviso] };
  return null;
}

/** Tipos de link de e-mail que a rota /auth/confirm aceita. */
export const EMAIL_LINK_TYPES = ['email', 'signup', 'recovery'] as const;
export type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number];

export function parseEmailLinkType(value: string | null): EmailLinkType | null {
  return (EMAIL_LINK_TYPES as readonly string[]).includes(value ?? '') ? (value as EmailLinkType) : null;
}

/** Depois do link: recuperação vai para a nova senha; confirmação de cadastro, para o app. */
export function afterEmailLink(type: EmailLinkType): '/' | '/nova-senha' {
  return type === 'recovery' ? '/nova-senha' : '/';
}
