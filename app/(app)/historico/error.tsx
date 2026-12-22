'use client';

import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export default function HistoryError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const isConfig = /DATABASE_URL|SUPABASE/.test(error.message);

  return (
    <main className="flex flex-1 items-start justify-center pt-10">
      <Card className="w-full max-w-md border-destructive/40">
        <CardContent className="flex flex-col gap-4">
          <p className="flex items-center gap-2 font-medium text-destructive">
            <TriangleAlert className="size-5" aria-hidden />
            Não consegui carregar o histórico
          </p>
          <p className="text-sm text-muted-foreground">
            {isConfig
              ? 'A configuração do banco está faltando. Confira o .env.local (veja o .env.example).'
              : 'O banco pode estar fora do ar ou a conexão caiu. Seus dados estão salvos; tente de novo.'}
          </p>
          {error.digest && <p className="text-xs text-muted-foreground">Código: {error.digest}</p>}
          <Button onClick={() => retry()} className="self-start">
            Tentar de novo
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
