'use client';

import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signIn, type SignInState } from '@/lib/actions/auth';

export function LoginForm() {
  const [state, formAction, isPending] = useActionState<SignInState, FormData>(signIn, { error: null, email: '' });

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">E-mail</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          defaultValue={state.email}
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Senha</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-11" />
      </div>
      {state.error && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          {state.error}
        </p>
      )}
      <Button type="submit" size="xl" className="mt-2 w-full font-semibold" disabled={isPending}>
        {isPending && <LoaderCircle className="animate-spin" aria-hidden />}
        {isPending ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  );
}
