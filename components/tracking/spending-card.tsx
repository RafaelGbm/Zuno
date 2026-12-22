import { Wallet } from 'lucide-react';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import type { PlanRow } from '@/lib/db/schema';
import type { YearMonth } from '@/lib/engine/types';
import { formatMonthLong } from '@/lib/format';
import { loadSpendingItems } from '@/lib/tracking/load';
import { BlockError, tryLoad } from './block';
import { SpendingList } from './spending-list';

/**
 * "Quanto gastou?" (regra 7, gastar bem): os gastos marcados como acompanhados. Sem nenhum,
 * o card some do painel (no histórico, mostra como ligar).
 */
export async function SpendingCard({ plan, month, hideWhenEmpty = true }: { plan: PlanRow; month: YearMonth; hideWhenEmpty?: boolean }) {
  const loaded = await tryLoad('gasto real', () => loadSpendingItems(plan, month));
  if (!loaded.ok) return <BlockError title="Quanto gastou?" />;
  const items = loaded.value;
  if (items.length === 0 && hideWhenEmpty) return null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Wallet className="size-4 text-primary" aria-hidden />
            Quanto gastou em {formatMonthLong(month).toLowerCase()}?
          </p>
          <p className="text-xs text-muted-foreground">Informe o total do mês. Pode atualizar quantas vezes quiser.</p>
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum gasto acompanhado. Na{' '}
            <Link href="/plano" className="text-primary underline-offset-4 hover:underline">
              tela Plano
            </Link>
            , marque &quot;Acompanhar&quot; num gasto (ex.: Lazer) para comparar o planejado com o real.
          </p>
        ) : (
          <SpendingList items={items} month={month} />
        )}
      </CardContent>
    </Card>
  );
}
