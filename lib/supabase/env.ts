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

/** Chave secreta (só servidor): excluir conta e o `npm run db:seed`. */
export function supabaseSecretKey(): string {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error('SUPABASE_SECRET_KEY não configurada. Veja .env.example.');
  return key;
}
