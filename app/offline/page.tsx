import { WifiOff } from 'lucide-react';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Sem internet' };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-muted">
        <WifiOff className="size-7 text-muted-foreground" aria-hidden />
      </span>
      <h1 className="text-xl font-semibold">Você está sem internet</h1>
      <p className="text-sm text-muted-foreground">
        O Zuno precisa de conexão para mostrar seus dados. Assim que a internet voltar, é só recarregar.
      </p>
      {/* Recarga completa de propósito: sem internet, a navegação do cliente não funcionaria. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">
        Tentar de novo
      </a>
    </main>
  );
}
