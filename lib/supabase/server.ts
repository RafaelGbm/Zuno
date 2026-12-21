import { createServerClient } from '@supabase/ssr';
import { io } from 'next/cache';
import { cookies } from 'next/headers';
import { supabaseEnv } from './env';

/** Cliente do Supabase para Server Components e Server Actions. Um por requisição. */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  // Daqui em diante tudo é por requisição: o cliente e a validação do JWT leem a hora, e as
  // páginas também (todayIso). Sem isso, o Next acusa leitura de hora na pré-renderização.
  await io();
  const { url, publishableKey } = supabaseEnv();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components não podem gravar cookies. O proxy renova a sessão.
        }
      },
    },
  });
}
