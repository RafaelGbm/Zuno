import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isAllowedEmail, supabaseEnvOrNull } from './lib/supabase/env';

// /auth/callback: volta do Google, ainda sem sessão (a rota cria a sessão).
const PUBLIC_PATHS = ['/login', '/offline', '/auth/callback'];

/**
 * Renova a sessão do Supabase a cada requisição e manda para /login quem não
 * está autenticado (ou não é o e-mail autorizado).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  // Sem configuração não há sessão para renovar. As páginas com dados exigem
  // usuário no servidor (requireUser) e mostram o erro de configuração.
  const env = supabaseEnvOrNull();
  if (!env) return response;
  const { url, publishableKey } = env;

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // getClaims valida o JWT; não troque por getSession (que confia no cookie).
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === 'string' ? data.claims.email : null;
  const authenticated = Boolean(data?.claims.sub) && isAllowedEmail(email);

  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  if (!authenticated && !isPublic) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    return NextResponse.redirect(loginUrl);
  }
  if (authenticated && pathname === '/login') {
    const home = request.nextUrl.clone();
    home.pathname = '/';
    home.search = '';
    return NextResponse.redirect(home);
  }
  return response;
}

export const config = {
  matcher: [
    // Tudo menos arquivos estáticos, ícones, manifest, service worker, página offline e a rota
    // do agendador (que se protege com o CRON_SECRET).
    '/((?!_next/static|_next/image|favicon.ico|icon|icons/|apple-icon|manifest.webmanifest|sw.js|offline|api/cron/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
