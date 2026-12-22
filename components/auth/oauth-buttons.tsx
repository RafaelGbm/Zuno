import { Skeleton } from '@/components/ui/skeleton';
import { signInWithProvider } from '@/lib/actions/auth';
import { OAUTH_PROVIDERS, type OAuthProvider } from '@/lib/auth/oauth';
import { getEnabledProviders } from '@/lib/supabase/providers';
import { ProviderLogo } from './brand-icons';
import { ProviderSubmit } from './provider-submit';

// Texto e cores das diretrizes de marca do Google (botão escuro).
const BUTTONS: Record<OAuthProvider, { label: string; className: string }> = {
  google: {
    label: 'Fazer login com o Google',
    className: 'border-[#8E918F] bg-[#131314] text-[#E3E3E3] hover:bg-[#1f1f22]',
  },
};

/** Botão do Google na tela de login: só aparece se o provedor estiver ligado no Supabase. */
export async function OAuthButtons() {
  const enabled = await getEnabledProviders();
  const providers = OAUTH_PROVIDERS.filter((provider) => enabled[provider]);
  if (providers.length === 0) return null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        {providers.map((provider) => (
          <form key={provider} action={signInWithProvider}>
            <input type="hidden" name="provider" value={provider} />
            <ProviderSubmit
              size="xl"
              pendingLabel="Abrindo…"
              className={`w-full border font-medium ${BUTTONS[provider].className}`}
            >
              <ProviderLogo provider={provider} className="size-5" />
              {BUTTONS[provider].label}
            </ProviderSubmit>
          </form>
        ))}
      </div>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        ou com e-mail
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

export function OAuthButtonsSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando as opções de login">
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
    </div>
  );
}
