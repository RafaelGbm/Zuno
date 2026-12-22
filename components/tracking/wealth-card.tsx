import { Landmark } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import type { PlanRow } from '@/lib/db/schema';
import { formatBRL, formatDate } from '@/lib/format';
import { todayIso } from '@/lib/dates';
import { loadBalanceForm, loadWealthView } from '@/lib/tracking/load';
import { BalancesSheet } from './balances-sheet';
import { BlockError, tryLoad } from './block';
import { WealthChart } from './wealth-chart';

/** Patrimônio: total de hoje, aportado no ano, rendimento informado e o gráfico mês a mês. */
export async function WealthCard({ plan, today }: { plan: PlanRow; today: string }) {
  const loaded = await tryLoad('patrimônio', () => Promise.all([loadWealthView(plan, today), loadBalanceForm(plan)]));
  if (!loaded.ok) return <BlockError title="Patrimônio" />;
  const [wealth, form] = loaded.value;
  const hasData = wealth.points.some((point) => point.total > 0);

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Landmark className="size-4 text-primary" aria-hidden />
            Patrimônio
          </p>
          <BalancesSheet form={form} />
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-3xl font-semibold tracking-tight tabular-nums">{formatBRL(wealth.total)}</p>
          <p className="text-sm text-muted-foreground tabular-nums">
            Reserva, metas e carteira.{' '}
            {wealth.contributedThisYear > 0 && (
              <>
                Aportado em {wealth.year}: <span className="text-foreground">{formatBRL(wealth.contributedThisYear)}</span>.
              </>
            )}
          </p>
          {wealth.gained !== 0 && (
            <p className="text-sm tabular-nums">
              {wealth.gained > 0 ? (
                <>
                  Rendeu <span className="font-medium text-primary">{formatBRL(wealth.gained)}</span> pelos saldos que você informou.
                </>
              ) : (
                <>Os saldos informados estão {formatBRL(-wealth.gained)} abaixo das transferências (dinheiro usado ou resgatado).</>
              )}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {wealth.lastReportAt
              ? `Saldos informados pela última vez em ${formatDate(todayIso(new Date(wealth.lastReportAt)))}.`
              : 'O app conta só as transferências. Atualize os saldos de vez em quando para incluir o rendimento.'}
          </p>
        </div>

        {hasData ? (
          <WealthChart points={wealth.points} />
        ) : (
          <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">
            O gráfico começa quando você tiver saldo guardado: marque as transferências do checklist como feitas.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
