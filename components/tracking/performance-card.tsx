import { TrendingUp } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import type { PlanRow } from '@/lib/db/schema';
import { formatBRL, formatMonthShort, formatPercent } from '@/lib/format';
import { loadPerformanceView } from '@/lib/tracking/load';
import { BlockError, tryLoad } from './block';

function signedBRL(cents: number): string {
  return `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${formatBRL(Math.abs(cents))}`;
}

function Row({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="flex flex-col">
        <span className="text-muted-foreground">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </span>
      <span className="text-right font-medium tabular-nums">{value}</span>
    </div>
  );
}

/** Carteira contra CDI e IPCA: "e se cada aporte tivesse rendido o CDI?". */
export async function PerformanceCard({ plan, today }: { plan: PlanRow; today: string }) {
  const loaded = await tryLoad('rentabilidade', () => loadPerformanceView(plan, today));
  if (!loaded.ok) return <BlockError title="Carteira x CDI e IPCA" />;
  const view = loaded.value;

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <TrendingUp className="size-4 text-primary" aria-hidden />
          Carteira x CDI e IPCA
        </p>

        {!view ? (
          <p className="text-sm text-muted-foreground">A comparação aparece depois do primeiro aporte da carteira marcado como feito.</p>
        ) : (
          <>
            <div className="flex flex-col gap-0.5">
              <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
                <span className="text-2xl font-semibold tracking-tight">{formatBRL(view.value)}</span>
                <span className="text-sm text-muted-foreground">de {formatBRL(view.invested)} aportados</span>
              </p>
              <p className={view.gain > 0 ? 'text-sm text-primary tabular-nums' : 'text-sm text-muted-foreground tabular-nums'}>
                {signedBRL(view.gain)} ({view.gain >= 0 ? '+' : '−'}
                {formatPercent(Math.abs(view.gainShare), 1)}) desde {formatMonthShort(view.since)}
              </p>
            </div>

            <div className="flex flex-col gap-2 border-t border-border pt-3">
              {view.cdiValue === null || view.ipcaValue === null ? (
                <p className="text-sm text-muted-foreground">Sem as taxas do Banco Central agora: a comparação volta quando elas carregarem.</p>
              ) : (
                <>
                  <Row
                    label="Se tudo rendesse o CDI"
                    value={formatBRL(view.cdiValue)}
                    hint={`Carteira ${signedBRL(view.value - view.cdiValue)} ${view.value >= view.cdiValue ? 'acima' : 'abaixo'}`}
                  />
                  <Row
                    label="Só corrigido pela inflação (IPCA)"
                    value={formatBRL(view.ipcaValue)}
                    hint={`Carteira ${signedBRL(view.value - view.ipcaValue)} ${view.value >= view.ipcaValue ? 'acima' : 'abaixo'}`}
                  />
                </>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              {view.pricedByMarket ? 'Valor de hoje pela cotação do dia. ' : 'Valor de hoje pelos preços cadastrados no plano. '}
              Em poucos meses a comparação oscila muito: o plano é de longo prazo, e queda não é motivo para vender.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
