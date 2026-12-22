import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/login-form';
import { OAuthButtons, OAuthButtonsSkeleton } from '@/components/auth/oauth-buttons';
import { OAuthErrorNotice } from '@/components/auth/oauth-error-notice';

export const metadata: Metadata = { title: 'Entrar' };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-8 px-6 py-10">
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-2 text-sm font-medium text-primary">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
            Z
          </span>
          Zuno
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Para onde vai cada real.</h1>
        <p className="text-sm text-muted-foreground">Entre para ver a divisão do mês e onde investir.</p>
      </div>
      <div className="flex flex-col gap-4">
        <Suspense fallback={null}>
          <OAuthErrorNotice />
        </Suspense>
        <Suspense fallback={<OAuthButtonsSkeleton />}>
          <OAuthButtons />
        </Suspense>
        <LoginForm />
      </div>
    </main>
  );
}
