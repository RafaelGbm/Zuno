'use client';

import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { loginNotice } from '@/lib/auth/notices';

/** Aviso que chega pela URL (`?erro=` ou `?aviso=`). Fica sob Suspense: lê a URL. */
export function LoginNotice() {
  const params = useSearchParams();
  const notice = loginNotice({ erro: params.get('erro'), aviso: params.get('aviso') });
  if (!notice) return null;

  const isError = notice.tone === 'error';
  return (
    <p
      role={isError ? 'alert' : 'status'}
      className={
        isError
          ? 'flex items-start gap-2 rounded-xl border border-destructive/40 px-3 py-2.5 text-sm'
          : 'flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/[0.06] px-3 py-2.5 text-sm'
      }
    >
      {isError ? (
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
      ) : (
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      )}
      {notice.text}
    </p>
  );
}
