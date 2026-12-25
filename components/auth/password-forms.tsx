'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { requestPasswordReset, updatePassword, type NewPasswordState, type ResetState } from '@/lib/actions/auth';
import { PASSWORD_MIN } from '@/lib/auth/forms';
import { AuthField, EmailSentPanel, FormError, SubmitButton } from './auth-fields';

/** "Esqueci a senha": pede o e-mail e manda o link. */
export function ForgotPasswordForm() {
  const [state, formAction, isPending] = useActionState<ResetState, FormData>(requestPasswordReset, {
    status: 'idle',
    email: '',
    error: null,
  });

  if (state.status === 'sent') {
    return (
      <EmailSentPanel title="Confira seu e-mail">
        <p>
          Se existir uma conta com <span className="text-foreground">{state.email}</span>, mandamos um link para criar uma
          nova senha. Ele vale por 1 hora.
        </p>
        <Link href="/login" className="text-primary underline-offset-4 hover:underline">
          Voltar para entrar
        </Link>
      </EmailSentPanel>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <AuthField
        id="email"
        label="E-mail da conta"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.email}
      />
      {state.error && <FormError>{state.error}</FormError>}
      <SubmitButton pending={isPending} pendingLabel="Enviando…">
        Enviar link
      </SubmitButton>
    </form>
  );
}

/** Nova senha: depois do link de redefinição ou pelo "Trocar senha" da tela Plano. */
export function NewPasswordForm() {
  const [state, formAction, isPending] = useActionState<NewPasswordState, FormData>(updatePassword, {
    errors: {},
    error: null,
  });

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <AuthField
        id="password"
        label="Nova senha"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN}
        hint={`Pelo menos ${PASSWORD_MIN} caracteres.`}
        error={state.errors.password}
      />
      <AuthField
        id="confirm"
        label="Repita a nova senha"
        type="password"
        autoComplete="new-password"
        required
        error={state.errors.confirm}
      />
      {state.error && <FormError>{state.error}</FormError>}
      <SubmitButton pending={isPending} pendingLabel="Salvando…">
        Salvar nova senha
      </SubmitButton>
    </form>
  );
}
