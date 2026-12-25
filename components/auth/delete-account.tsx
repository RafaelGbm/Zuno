'use client';

import { LoaderCircle, Trash2 } from 'lucide-react';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { deleteAccount, type DeleteAccountState } from '@/lib/actions/auth';
import { DELETE_CONFIRMATION } from '@/lib/auth/forms';
import { FormError } from './auth-fields';

/** "Excluir minha conta": abre uma confirmação que pede para digitar EXCLUIR. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [state, formAction, isPending] = useActionState<DeleteAccountState, FormData>(deleteAccount, { error: null });
  const matches = typed.trim().toUpperCase() === DELETE_CONFIRMATION;

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} className="self-start text-destructive">
        <Trash2 aria-hidden />
        Excluir minha conta
      </Button>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-xl border border-destructive/40 p-4">
      <p className="text-sm">
        Isso apaga sua conta, seu plano, as entradas e todo o histórico. <strong>Não dá para desfazer.</strong>
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="confirm-delete">Digite {DELETE_CONFIRMATION} para confirmar</Label>
        <Input
          id="confirm-delete"
          name="confirm"
          autoComplete="off"
          autoCapitalize="characters"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className="h-11"
        />
      </div>
      {state.error && <FormError>{state.error}</FormError>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setOpen(false);
            setTyped('');
          }}
          disabled={isPending}
        >
          Cancelar
        </Button>
        <Button type="submit" variant="destructive" disabled={!matches || isPending}>
          {isPending && <LoaderCircle className="animate-spin" aria-hidden />}
          {isPending ? 'Excluindo…' : 'Excluir de vez'}
        </Button>
      </div>
    </form>
  );
}
