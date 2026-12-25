import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth/auth-shell';
import { ForgotPasswordForm } from '@/components/auth/password-forms';

export const metadata: Metadata = { title: 'Esqueci a senha' };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Esqueci a senha"
      description="Digite o e-mail da sua conta e mandamos um link para você criar uma senha nova."
      footer={
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Voltar para entrar
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
