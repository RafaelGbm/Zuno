export function supabaseEnvOrNull(): { url: string; publishableKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && publishableKey ? { url, publishableKey } : null;
}

/** Variáveis públicas do Supabase. Falha cedo, com mensagem clara, se faltarem. */
export function supabaseEnv(): { url: string; publishableKey: string } {
  const env = supabaseEnvOrNull();
  if (!env) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY não configuradas. Veja .env.example.',
    );
  }
  return env;
}

/** E-mail autorizado a entrar no app (uso pessoal). Comparação sem diferenciar maiúsculas. */
export function isAllowedEmail(email: string | null | undefined): boolean {
  const allowed = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
  if (!allowed) return false;
  return email?.trim().toLowerCase() === allowed;
}
