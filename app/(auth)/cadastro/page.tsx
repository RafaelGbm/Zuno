import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { OAuthButtons, OAuthButtonsSkeleton } from '@/components/auth/oauth-buttons';
import { SignUpForm } from '@/components/auth/sign-up-form';

export const metadata: Metadata = { title: 'Criar conta' };

export default function SignUpPage() {
  return (
    <AuthShell
      title="Crie sua conta"
      description="Monte seu plano em poucos minutos. O Zuno só sugere: nunca mexe no seu dinheiro nem pede senha de banco."
      footer={
        <>
          Já tem conta?{' '}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <Suspense fallback={<OAuthButtonsSkeleton />}>
        <OAuthButtons />
      </Suspense>
      <SignUpForm />
    </AuthShell>
  );
}
