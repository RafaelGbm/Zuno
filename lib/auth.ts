import { redirect } from 'next/navigation';
import { cache } from 'react';
import { isAllowedEmail } from './supabase/env';
import { createSupabaseServerClient } from './supabase/server';

export interface SessionUser {
  id: string;
  email: string;
}

/** Usuário da sessão atual (JWT validado), ou null. Memorizado por requisição. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const email = typeof claims?.email === 'string' ? claims.email : null;
  if (!claims?.sub || !email || !isAllowedEmail(email)) return null;
  return { id: claims.sub, email };
});

/** Exige sessão válida; sem ela, manda para /login. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return user;
}
