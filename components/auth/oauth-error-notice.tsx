'use client';

import { TriangleAlert } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { oauthErrorMessage } from '@/lib/auth/oauth';

/** Erro da volta do Google (`/login?erro=...`). Fica sob Suspense: lê a URL. */
export function OAuthErrorNotice() {
  const message = oauthErrorMessage(useSearchParams().get('erro'));
  if (!message) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 px-3 py-2.5 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
      {message}
    </p>
  );
}
