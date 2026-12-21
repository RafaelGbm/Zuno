'use client';

import { Undo2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { deleteIncome } from '@/lib/actions/allocations';

/** Desfaz uma entrada (apaga a divisão dela). Pede um segundo toque para confirmar. */
export function UndoIncomeButton({ incomeId }: { incomeId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const onClick = () => {
    if (!confirming) {
      setConfirming(true);
      setTimeout(() => setConfirming(false), 4000);
      return;
    }
    startTransition(async () => {
      const result = await deleteIncome(incomeId);
      if (!result.ok) setError(result.error);
    });
  };

  return (
    <Button
      variant={confirming ? 'destructive' : 'ghost'}
      size={confirming ? 'xs' : 'icon-xs'}
      onClick={onClick}
      disabled={isPending}
      aria-label={confirming ? 'Confirmar: apagar entrada e divisão' : 'Desfazer entrada'}
      title={error ?? 'Desfazer entrada'}
      className={confirming ? undefined : 'text-muted-foreground'}
    >
      {confirming ? 'Apagar?' : <Undo2 aria-hidden />}
    </Button>
  );
}
