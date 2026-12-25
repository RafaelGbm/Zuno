'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { signIn, type SignInState } from '@/lib/actions/auth';
import { AuthField, FormError, ResendConfirmation, SubmitButton } from './auth-fields';

export function LoginForm() {
  const [state, formAction, isPending] = useActionState<SignInState, FormData>(signIn, {
    error: null,
    email: '',
    unconfirmed: false,
  });

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <AuthField
        id="email"
        label="E-mail"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.email}
      />
      <AuthField
        id="password"
        label="Senha"
        type="password"
        autoComplete="current-password"
        required
        labelAside={
          <Link href="/esqueci-senha" className="text-sm text-primary underline-offset-4 hover:underline">
            Esqueci a senha
          </Link>
        }
      />
      {state.error && <FormError>{state.error}</FormError>}
      {state.unconfirmed && <ResendConfirmation email={state.email} />}
      <SubmitButton pending={isPending} pendingLabel="Entrando…">
        Entrar
      </SubmitButton>
    </form>
  );
}
