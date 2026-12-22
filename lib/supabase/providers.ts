import { connection } from 'next/server';
import { NO_PROVIDERS, parseEnabledProviders, type EnabledProviders } from '../auth/oauth';
import { supabaseEnvOrNull } from './env';

/**
 * Provedores de login ligados no Supabase deste ambiente (local: `supabase/config.jsonc`;
 * nuvem: painel do Supabase). Só aparecem os botões que funcionam. Falha = nenhum.
 */
export async function getEnabledProviders(): Promise<EnabledProviders> {
  // Por requisição: no pré-render o Next cancelaria o fetch (e pareceria uma falha).
  await connection();
  const env = supabaseEnvOrNull();
  if (!env) return NO_PROVIDERS;
  try {
    const response = await fetch(`${env.url}/auth/v1/settings`, {
      headers: { apikey: env.publishableKey },
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return NO_PROVIDERS;
    return parseEnabledProviders(await response.json());
  } catch (error) {
    console.error('[login] Não consegui ler os provedores do Supabase:', error);
    return NO_PROVIDERS;
  }
}
