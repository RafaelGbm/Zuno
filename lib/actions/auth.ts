'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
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

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}
