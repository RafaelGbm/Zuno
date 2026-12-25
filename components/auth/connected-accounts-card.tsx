import { isAuthSessionMissingError } from '@supabase/supabase-js';
import { CircleCheck, KeyRound, TriangleAlert } from 'lucide-react';
import { BlockError, tryLoad } from '@/components/tracking/block';
import { Card, CardContent } from '@/components/ui/card';
import { connectAccount, disconnectAccount } from '@/lib/actions/auth';
import { OAUTH_PROVIDERS, oauthErrorMessage, PROVIDER_NAME } from '@/lib/auth/oauth';
import { getEnabledProviders } from '@/lib/supabase/providers';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ProviderLogo } from './brand-icons';
import { ProviderSubmit } from './provider-submit';

const DONE_MESSAGES: Record<string, string> = {
  conectada: 'Conta conectada. Da próxima vez, é só entrar com ela.',
  desconectada: 'Conta desconectada. O login por e-mail e senha continua.',
};

/**
 * Conta Google ligada ao usuário. Com o mesmo e-mail do app, o Supabase liga sozinho no
 * primeiro login; com e-mail diferente, conecta aqui.
 */
export async function ConnectedAccountsCard({ status }: { status: string | null }) {
  const loaded = await tryLoad('contas conectadas', async () => {
    const supabase = await createSupabaseServerClient();
    const [enabled, identities] = await Promise.all([getEnabledProviders(), supabase.auth.getUserIdentities()]);
    // Sessão encerrada em outro lugar (o token ainda vale por até 1 hora): não é falha do app.
    if (identities.error && isAuthSessionMissingError(identities.error)) return null;
    if (identities.error) throw identities.error;
    return { enabled, identities: identities.data.identities };
  });
  if (!loaded.ok) return <BlockError title="Contas conectadas" />;
  if (!loaded.value) {
    return <BlockError title="Contas conectadas" message="Sua sessão terminou. Saia e entre de novo para ver as contas conectadas." />;
  }
  const { enabled, identities } = loaded.value;

  const rows = OAUTH_PROVIDERS.map((provider) => {
    const identity = identities.find((item) => item.provider === provider);
    const email: unknown = identity?.identity_data?.email;
    return { provider, linked: Boolean(identity), email: typeof email === 'string' ? email : null };
  }).filter((row) => enabled[row.provider] || row.linked);

  const done = status ? DONE_MESSAGES[status] : undefined;
  const error = done ? null : oauthErrorMessage(status);

  return (
    <Card id="contas" className="scroll-mt-6">
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="flex items-center gap-2 text-sm font-normal text-muted-foreground">
            <KeyRound className="size-4 text-primary" aria-hidden />
            Contas conectadas
          </h2>
          <p className="text-xs text-muted-foreground">Entre com o Google, sem digitar senha.</p>
        </div>
        {done && (
          <p role="status" className="flex items-start gap-2 text-sm">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            {done}
          </p>
        )}
        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
            {error}
          </p>
        )}

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            O login com Google ainda não foi ligado no Supabase. Depois de ligar, a conta aparece aqui.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((row) => (
              <li key={row.provider} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
                    <ProviderLogo provider={row.provider} className="size-4.5" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{PROVIDER_NAME[row.provider]}</span>
                    <span className="truncate text-sm text-muted-foreground">
                      {row.linked ? (row.email ?? 'Conectada') : 'Não conectada'}
                    </span>
                  </span>
                </span>
                <form action={row.linked ? disconnectAccount : connectAccount} className="shrink-0">
                  <input type="hidden" name="provider" value={row.provider} />
                  {row.linked ? (
                    <ProviderSubmit
                      variant="ghost"
                      size="sm"
                      pendingLabel="Desconectando…"
                      disabled={identities.length < 2}
                      className="text-muted-foreground"
                      aria-label={`Desconectar ${PROVIDER_NAME[row.provider]}`}
                    >
                      Desconectar
                    </ProviderSubmit>
                  ) : (
                    <ProviderSubmit
                      variant="outline"
                      size="sm"
                      pendingLabel="Abrindo…"
                      disabled={!enabled[row.provider]}
                      aria-label={`Conectar ${PROVIDER_NAME[row.provider]}`}
                    >
                      Conectar
                    </ProviderSubmit>
                  )}
                </form>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
