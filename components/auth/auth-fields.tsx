'use client';

import { CircleCheck, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { resendConfirmation } from '@/lib/actions/auth';

/* Peças dos formulários de conta. */

export function AuthField({
  id,
  label,
  error,
  hint,
  labelAside,
  ...input
}: React.ComponentProps<typeof Input> & {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  labelAside?: React.ReactNode;
}) {
  const describedBy = error ? `${id}-erro` : hint ? `${id}-dica` : undefined;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {labelAside}
      </div>
      <Input id={id} name={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className="h-11" {...input} />
      {error ? (
        <p id={`${id}-erro`} className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-dica`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

export function SubmitButton({ pending, children, pendingLabel }: { pending: boolean; children: React.ReactNode; pendingLabel: string }) {
  return (
    <Button type="submit" size="xl" className="mt-2 w-full font-semibold" disabled={pending}>
      {pending && <LoaderCircle className="animate-spin" aria-hidden />}
      {pending ? pendingLabel : children}
    </Button>
  );
}

/** "Reenviar e-mail de confirmação", com o resultado logo abaixo. */
export function ResendConfirmation({ email }: { email: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function resend() {
    startTransition(async () => {
      const response = await resendConfirmation(email);
      setResult(response.ok ? { ok: true, text: 'Enviamos de novo. Confira também o spam.' } : { ok: false, text: response.error });
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="outline" onClick={resend} disabled={pending} className="w-full">
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? 'Reenviando…' : 'Reenviar e-mail de confirmação'}
      </Button>
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className="flex items-start gap-1.5 text-sm">
          {result.ok ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          ) : (
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          )}
          {result.text}
        </p>
      )}
    </div>
  );
}

/** Painel de "confira seu e-mail" depois de cadastrar ou pedir nova senha. */
export function EmailSentPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/[0.06] p-4">
      <p className="flex items-center gap-2 font-medium">
        <CircleCheck className="size-5 text-primary" aria-hidden />
        {title}
      </p>
      <div className="flex flex-col gap-3 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}
