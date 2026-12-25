import { NextResponse, type NextRequest } from 'next/server';
import { oauthErrorCode, safeNextPath, type OAuthErrorCode } from '@/lib/auth/oauth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Volta do Google (login ou "Conectar" na tela Plano). Troca o código pela sessão
 * (PKCE: o verificador ficou num cookie quando o login começou).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNextPath(searchParams.get('next'));
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));
  const fail = (code: OAuthErrorCode) => to(next === '/plano' ? `/plano?conta=${code}#contas` : `/login?erro=${code}`);

  const code = searchParams.get('code');
  if (!code) {
    return fail(
      oauthErrorCode({
        error: searchParams.get('error'),
        errorCode: searchParams.get('error_code'),
        description: searchParams.get('error_description'),
      }),
    );
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error('[login] Falha ao trocar o código do provedor:', error);
    return fail(oauthErrorCode({ error: null, errorCode: error.code ?? null, description: error.message }));
  }
  return to(next === '/plano' ? '/plano?conta=conectada#contas' : '/');
}
