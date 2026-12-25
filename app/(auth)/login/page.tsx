import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';
import { LoginNotice } from '@/components/auth/login-notice';
import { OAuthButtons, OAuthButtonsSkeleton } from '@/components/auth/oauth-buttons';

export const metadata: Metadata = { title: 'Entrar' };

export default function LoginPage() {
  return (
    <AuthShell
      title="Para onde vai cada real."
      description="Entre para ver a divisão do mês e onde investir."
      footer={
        <>
          Ainda não tem conta?{' '}
          <Link href="/cadastro" className="font-medium text-primary underline-offset-4 hover:underline">
            Criar conta
          </Link>
        </>
      }
    >
      <Suspense fallback={null}>
        <LoginNotice />
      </Suspense>
      <Suspense fallback={<OAuthButtonsSkeleton />}>
        <OAuthButtons />
      </Suspense>
      <LoginForm />
    </AuthShell>
  );
}
