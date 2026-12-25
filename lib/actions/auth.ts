'use server';

import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireUser } from '../auth';
import {
  authErrorMessage,
  DELETE_CONFIRMATION,
  emailSchema,
  fieldErrors,
  newPasswordSchema,
  signInSchema,
  signUpSchema,
  type FieldErrors,
} from '../auth/forms';
import { oauthProviderSchema, type OAuthNext } from '../auth/oauth';
import { supabaseEnv, supabaseSecretKey } from '../supabase/env';
import { createSupabaseServerClient } from '../supabase/server';
import type { ActionResult } from './allocations';

/*
 * Conta: entrar, criar conta, confirmar e-mail, trocar senha e excluir. Os links dos e-mails
 * apontam para /auth/confirm (modelos em supabase/templates), que cria a sessão.
 */

const text = (formData: FormData, name: string) => String(formData.get(name) ?? '');

export interface SignInState {
  error: string | null;
  email: string;
  /** Senha certa, mas o e-mail ainda não foi confirmado: a tela oferece reenviar o link. */
  unconfirmed: boolean;
}

export async function signIn(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const email = text(formData, 'email').trim();
  const parsed = signInSchema.safeParse({ email, password: text(formData, 'password') });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.', email, unconfirmed: false };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Qualquer outro erro vira "e-mail ou senha incorretos": não revela quem tem conta.
    const code = error.code === 'email_not_confirmed' || error.code?.startsWith('over_') ? error.code : 'invalid_credentials';
    return { error: authErrorMessage(code), email, unconfirmed: code === 'email_not_confirmed' };
  }
  redirect('/');
}

export interface SignUpState {
  status: 'idle' | 'sent';
  email: string;
  errors: FieldErrors;
  error: string | null;
}

/**
 * Cria a conta e manda o e-mail de confirmação. E-mail já cadastrado responde igual (o
 * Supabase não diz), para não revelar quem tem conta.
 */
export async function signUp(_previous: SignUpState, formData: FormData): Promise<SignUpState> {
  const email = text(formData, 'email').trim();
  const parsed = signUpSchema.safeParse({ email, password: text(formData, 'password'), confirm: text(formData, 'confirm') });
  if (!parsed.success) return { status: 'idle', email, errors: fieldErrors(parsed.error), error: null };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signUp({ email: parsed.data.email, password: parsed.data.password });
  if (error) {
    console.error('[cadastro] Falha ao criar a conta:', error.code, error.message);
    return { status: 'idle', email, errors: {}, error: authErrorMessage(error.code) };
  }
  return { status: 'sent', email: parsed.data.email, errors: {}, error: null };
}

/** "Reenviar e-mail de confirmação" (cadastro ou login com e-mail ainda não confirmado). */
export async function resendConfirmation(email: unknown): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, error: 'Digite um e-mail válido.' };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resend({ type: 'signup', email: parsed.data });
  if (error) return { ok: false, error: authErrorMessage(error.code) };
  return { ok: true };
}

export interface ResetState {
  status: 'idle' | 'sent';
  email: string;
  error: string | null;
}

/** "Esqueci a senha": manda o link de redefinição. Resposta igual exista a conta ou não. */
export async function requestPasswordReset(_previous: ResetState, formData: FormData): Promise<ResetState> {
  const email = text(formData, 'email').trim();
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { status: 'idle', email, error: 'Digite um e-mail válido.' };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data);
  if (error?.code?.startsWith('over_')) return { status: 'idle', email, error: authErrorMessage(error.code) };
  if (error) console.error('[senha] Falha ao pedir a redefinição:', error.code, error.message);
  return { status: 'sent', email: parsed.data, error: null };
}

export interface NewPasswordState {
  errors: FieldErrors;
  error: string | null;
}

/** Nova senha (depois do link de redefinição, ou "Trocar senha" na tela Plano). */
export async function updatePassword(_previous: NewPasswordState, formData: FormData): Promise<NewPasswordState> {
  await requireUser();
  const parsed = newPasswordSchema.safeParse({ password: text(formData, 'password'), confirm: text(formData, 'confirm') });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), error: null };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { errors: {}, error: authErrorMessage(error.code) };
  redirect('/plano?senha=alterada#conta');
}

export interface DeleteAccountState {
  error: string | null;
}

/** Exclui o usuário; o banco apaga em cascata o plano e tudo dele. Sem volta. */
export async function deleteAccount(_previous: DeleteAccountState, formData: FormData): Promise<DeleteAccountState> {
  const user = await requireUser();
  if (text(formData, 'confirm').trim().toUpperCase() !== DELETE_CONFIRMATION) {
    return { error: `Digite ${DELETE_CONFIRMATION} para confirmar.` };
  }

  const admin = createClient(supabaseEnv().url, supabaseSecretKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error('[conta] Falha ao excluir:', error.code, error.message);
    return { error: 'Não consegui excluir a conta agora. Tente de novo.' };
  }
  // O usuário já não existe: só limpa a sessão deste navegador.
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login?aviso=conta-excluida');
}

/** Endereço de volta do Google. Server actions sempre trazem o Origin (o Next confere). */
async function callbackUrl(next: OAuthNext): Promise<string | null> {
  const origin = (await headers()).get('origin');
  if (!origin) return null;
  const url = new URL('/auth/callback', origin);
  if (next !== '/') url.searchParams.set('next', next);
  return url.toString();
}

/** "Fazer login com o Google": manda para o Google. */
export async function signInWithProvider(formData: FormData): Promise<void> {
  const provider = oauthProviderSchema.safeParse(formData.get('provider'));
  const redirectTo = await callbackUrl('/');
  if (!provider.success || !redirectTo) redirect('/login?erro=falhou');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: provider.data, options: { redirectTo } });
  if (error || !data.url) {
    console.error('[login] Falha ao iniciar o login com', provider.data, error);
    redirect('/login?erro=falhou');
  }
  redirect(data.url);
}

/** Tela Plano: liga uma conta Google ao usuário (serve mesmo com e-mail diferente). */
export async function connectAccount(formData: FormData): Promise<void> {
  await requireUser();
  const provider = oauthProviderSchema.safeParse(formData.get('provider'));
  const redirectTo = await callbackUrl('/plano');
  if (!provider.success || !redirectTo) redirect('/plano?conta=falhou#contas');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.linkIdentity({ provider: provider.data, options: { redirectTo } });
  if (error || !data.url) {
    console.error('[contas] Falha ao conectar', provider.data, error);
    redirect('/plano?conta=falhou#contas');
  }
  redirect(data.url);
}

/** Desliga a conta Google. O login por e-mail e senha continua. */
export async function disconnectAccount(formData: FormData): Promise<void> {
  await requireUser();
  const provider = oauthProviderSchema.safeParse(formData.get('provider'));
  if (!provider.success) redirect('/plano?conta=falhou#contas');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUserIdentities();
  const identity = data?.identities.find((item) => item.provider === provider.data);
  // Nunca tira a última forma de entrar.
  if (error || !identity || data.identities.length < 2) redirect('/plano?conta=falhou#contas');

  const result = await supabase.auth.unlinkIdentity(identity);
  if (result.error) {
    console.error('[contas] Falha ao desconectar', provider.data, result.error);
    redirect('/plano?conta=falhou#contas');
  }
  revalidatePath('/plano');
  redirect('/plano?conta=desconectada#contas');
}

/** Sai só deste aparelho (o padrão do Supabase derrubaria todos, inclusive o celular). */
export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login');
}
