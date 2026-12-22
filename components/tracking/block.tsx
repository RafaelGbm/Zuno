import { TriangleAlert } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/*
 * Estados de carregando e de erro dos blocos de acompanhamento. Cada bloco carrega sozinho
 * (dentro de um <Suspense>), então um erro num card não derruba a página inteira.
 */

export function BlockSkeleton({ label, lines = 3, chart = false }: { label: string; lines?: number; chart?: boolean }) {
  return (
    <Card aria-busy="true" aria-label={`Carregando: ${label}`}>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-4 w-32" />
        {chart && <Skeleton className="h-44 w-full rounded-xl" />}
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton key={index} className="h-4" style={{ width: `${88 - index * 14}%` }} />
        ))}
      </CardContent>
    </Card>
  );
}

export function BlockError({ title, message }: { title: string; message?: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1.5">
        <p className="text-sm text-muted-foreground">{title}</p>
        <p role="alert" className="flex items-start gap-1.5 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          {message ?? 'Não consegui carregar agora. Atualize a página para tentar de novo.'}
        </p>
      </CardContent>
    </Card>
  );
}

/** Roda o carregamento; em caso de erro, registra no servidor e devolve `{ ok: false }`. */
export async function tryLoad<T>(label: string, load: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await load() };
  } catch (error) {
    console.error(`[${label}] Falha ao carregar:`, error);
    return { ok: false };
  }
}
