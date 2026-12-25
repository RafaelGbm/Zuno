import { z } from 'zod';

/* Validação dos formulários de conta (login, cadastro, senha) e tradução dos erros do Supabase. */

export const PASSWORD_MIN = 8;
/** Limite do bcrypt usado pelo Supabase. */
const PASSWORD_MAX = 72;

export const emailSchema = z.email('Digite um e-mail válido.').max(254, 'E-mail longo demais.');

const passwordField = z
  .string()
  .min(PASSWORD_MIN, `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`)
  .max(PASSWORD_MAX, `Use no máximo ${PASSWORD_MAX} caracteres.`);

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Digite a senha.'),
});

const samePassword = { message: 'As senhas não são iguais.', path: ['confirm'] };

export const signUpSchema = z
  .object({ email: emailSchema, password: passwordField, confirm: z.string() })
  .refine((data) => data.password === data.confirm, samePassword);

export const newPasswordSchema = z
  .object({ password: passwordField, confirm: z.string() })
  .refine((data) => data.password === data.confirm, samePassword);

/** Texto que a pessoa digita para confirmar a exclusão da conta. */
export const DELETE_CONFIRMATION = 'EXCLUIR';

/** Erro de campo para mostrar embaixo do input. */
export type FieldErrors = Partial<Record<'email' | 'password' | 'confirm', string>>;

export function fieldErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if ((field === 'email' || field === 'password' || field === 'confirm') && !errors[field]) {
      errors[field] = issue.message;
    }
  }
  return errors;
}

const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme seu e-mail antes de entrar: abra o link que enviamos.',
  weak_password: 'Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.',
  same_password: 'A nova senha precisa ser diferente da atual.',
  over_email_send_rate_limit: 'Muitos e-mails enviados agora. Tente de novo em alguns minutos.',
  over_request_rate_limit: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',
  signup_disabled: 'O cadastro está fechado no momento.',
  email_address_invalid: 'Esse e-mail não foi aceito. Confira e tente de novo.',
};

/** Mensagem em português para o código de erro do Supabase Auth. */
export function authErrorMessage(code: string | undefined): string {
  return (code && AUTH_ERRORS[code]) || 'Não deu certo agora. Tente de novo.';
}
