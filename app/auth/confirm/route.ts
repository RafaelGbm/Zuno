import { NextResponse, type NextRequest } from 'next/server';
import { afterEmailLink, parseEmailLinkType } from '@/lib/auth/notices';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Links dos e-mails (confirmar cadastro, redefinir senha). Usa o token_hash do modelo de
 * e-mail (supabase/templates), que funciona mesmo abrindo o e-mail em outro aparelho.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get('token_hash');
  const type = parseEmailLinkType(searchParams.get('type'));
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));

  if (!tokenHash || !type) return to('/login?erro=link-invalido');

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    console.error('[e-mail] Link inválido:', error.code, error.message);
    return to('/login?erro=link-invalido');
  }
  return to(afterEmailLink(type));
}
