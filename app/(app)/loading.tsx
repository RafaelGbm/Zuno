import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/** Skeleton do dashboard: mesma grade, blocos no lugar dos cards. */
export default function Loading() {
  return (
    <main className="flex flex-col gap-6" aria-busy="true" aria-label="Carregando o painel">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-56" />
        </div>
        <Skeleton className="h-12 w-full rounded-xl sm:w-32" />
      </header>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <SkeletonCard lines={4} tall />
          <SkeletonCard lines={5} />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={2} chart />
        </div>
        <div className="flex flex-col gap-4">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      </div>
    </main>
  );
}

function SkeletonCard({ lines, tall = false, chart = false }: { lines: number; tall?: boolean; chart?: boolean }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-4 w-28" />
        {tall && <Skeleton className="h-10 w-48" />}
        {chart && <Skeleton className="h-44 w-full rounded-xl" />}
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton key={index} className="h-4" style={{ width: `${90 - index * 12}%` }} />
        ))}
      </CardContent>
    </Card>
  );
}
