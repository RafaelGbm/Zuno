'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { signUp, type SignUpState } from '@/lib/actions/auth';
import { PASSWORD_MIN } from '@/lib/auth/forms';
import { AuthField, EmailSentPanel, FormError, ResendConfirmation, SubmitButton } from './auth-fields';

export function SignUpForm() {
  const [state, formAction, isPending] = useActionState<SignUpState, FormData>(signUp, {
    status: 'idle',
    email: '',
    errors: {},
    error: null,
  });

  if (state.status === 'sent') {
    return (
      <EmailSentPanel title="Confira seu e-mail">
        <p>
          Mandamos um link para <span className="text-foreground">{state.email}</span>. Abra o link para ativar a conta e
          começar.
        </p>
        <p>Não chegou em alguns minutos? Veja o spam ou peça de novo.</p>
        <ResendConfirmation email={state.email} />
        <Link href="/login" className="text-primary underline-offset-4 hover:underline">
          Voltar para entrar
        </Link>
      </EmailSentPanel>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <AuthField
        id="email"
        label="E-mail"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.email}
        error={state.errors.email}
      />
      <AuthField
        id="password"
        label="Senha"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN}
        hint={`Pelo menos ${PASSWORD_MIN} caracteres.`}
        error={state.errors.password}
      />
      <AuthField
        id="confirm"
        label="Repita a senha"
        type="password"
        autoComplete="new-password"
        required
        error={state.errors.confirm}
      />
      {state.error && <FormError>{state.error}</FormError>}
      <SubmitButton pending={isPending} pendingLabel="Criando…">
        Criar conta
      </SubmitButton>
    </form>
  );
}
