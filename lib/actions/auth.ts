'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireUser } from '../auth';
import { oauthProviderSchema, type OAuthNext } from '../auth/oauth';
import { isAllowedEmail } from '../supabase/env';
import { createSupabaseServerClient } from '../supabase/server';

export interface SignInState {
  error: string | null;
  email: string;
}

const credentials = z.object({
  email: z.email('Digite um e-mail válido.'),
  password: z.string().min(1, 'Digite a senha.'),
});

export async function signIn(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = credentials.safeParse({
    email: String(formData.get('email') ?? '').trim(),
    password: String(formData.get('password') ?? ''),
  });
  const email = String(formData.get('email') ?? '').trim();
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.', email };
  }

  // Mensagem igual para e-mail não autorizado e senha errada: não revela quem pode entrar.
  const invalid = { error: 'E-mail ou senha incorretos.', email };
  if (!isAllowedEmail(parsed.data.email)) return invalid;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return invalid;

  redirect('/');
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

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}
