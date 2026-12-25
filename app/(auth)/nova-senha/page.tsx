import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/auth-shell';
import { NewPasswordForm } from '@/components/auth/password-forms';

export const metadata: Metadata = { title: 'Nova senha' };

/** Com sessão (o proxy manda para o login quem não tem): link de redefinição ou "Trocar senha". */
export default function NewPasswordPage() {
  return (
    <AuthShell title="Crie uma nova senha" description="Depois de salvar, você continua conectado neste aparelho.">
      <NewPasswordForm />
    </AuthShell>
  );
}
