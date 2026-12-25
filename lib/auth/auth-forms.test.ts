import { describe, expect, it } from 'vitest';
import { authErrorMessage, fieldErrors, newPasswordSchema, signInSchema, signUpSchema } from './forms';
import { afterEmailLink, loginNotice, parseEmailLinkType } from './notices';

describe('signUpSchema', () => {
  it('aceita e-mail válido e senhas iguais com 8+ caracteres', () => {
    expect(signUpSchema.safeParse({ email: 'ana@exemplo.com', password: 'segura123', confirm: 'segura123' }).success).toBe(true);
  });

  it('aponta o erro no campo certo', () => {
    const result = signUpSchema.safeParse({ email: 'ana', password: 'curta', confirm: 'outra' });
    expect(result.success).toBe(false);
    if (result.success) return;
    const errors = fieldErrors(result.error);
    expect(errors.email).toBe('Digite um e-mail válido.');
    expect(errors.password).toContain('pelo menos 8');
  });

  it('senhas diferentes caem no campo de confirmação', () => {
    const result = signUpSchema.safeParse({ email: 'ana@exemplo.com', password: 'segura123', confirm: 'segura124' });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrors(result.error)).toEqual({ confirm: 'As senhas não são iguais.' });
  });

  it('recusa senha acima do limite do Supabase', () => {
    const long = 'a'.repeat(73);
    expect(signUpSchema.safeParse({ email: 'ana@exemplo.com', password: long, confirm: long }).success).toBe(false);
  });
});

describe('newPasswordSchema e signInSchema', () => {
  it('nova senha também exige confirmação igual', () => {
    expect(newPasswordSchema.safeParse({ password: 'segura123', confirm: 'segura123' }).success).toBe(true);
    expect(newPasswordSchema.safeParse({ password: 'segura123', confirm: '' }).success).toBe(false);
  });

  it('no login, só exige que a senha não esteja vazia', () => {
    expect(signInSchema.safeParse({ email: 'ana@exemplo.com', password: 'x' }).success).toBe(true);
    expect(signInSchema.safeParse({ email: 'ana@exemplo.com', password: '' }).success).toBe(false);
  });
});

describe('authErrorMessage', () => {
  it('traduz os códigos conhecidos e cai numa mensagem genérica', () => {
    expect(authErrorMessage('email_not_confirmed')).toContain('Confirme seu e-mail');
    expect(authErrorMessage('over_email_send_rate_limit')).toContain('Muitos e-mails');
    expect(authErrorMessage('codigo_novo')).toBe('Não deu certo agora. Tente de novo.');
    expect(authErrorMessage(undefined)).toBe('Não deu certo agora. Tente de novo.');
  });
});

describe('loginNotice', () => {
  it('erro de link e erros do Google em vermelho', () => {
    expect(loginNotice({ erro: 'link-invalido', aviso: null })?.tone).toBe('error');
    expect(loginNotice({ erro: 'cancelado', aviso: null })?.text).toContain('cancelado');
  });

  it('avisos conhecidos em verde; desconhecidos somem', () => {
    expect(loginNotice({ erro: null, aviso: 'conta-excluida' })).toEqual({
      tone: 'success',
      text: 'Sua conta e todos os seus dados foram excluídos.',
    });
    expect(loginNotice({ erro: 'xyz', aviso: 'abc' })).toBeNull();
  });
});

describe('links de e-mail', () => {
  it('só aceita os tipos esperados', () => {
    expect(parseEmailLinkType('recovery')).toBe('recovery');
    expect(parseEmailLinkType('magiclink')).toBeNull();
    expect(parseEmailLinkType(null)).toBeNull();
  });

  it('recuperação vai para a nova senha; cadastro vai para o app', () => {
    expect(afterEmailLink('recovery')).toBe('/nova-senha');
    expect(afterEmailLink('email')).toBe('/');
  });
});
