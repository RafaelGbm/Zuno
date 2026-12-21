import { Lightbulb } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import type { DashboardView, MarketStatus } from '@/lib/dashboard/view';
import { FIXED_INCOME_LABELS } from '@/lib/engine/fixed-income';
import { OPPORTUNITY_DROP } from '@/lib/engine/portfolio';
import { type Tip, type TipDetail, TIP_RULE_LABELS, TIPS_DISCLAIMER } from '@/lib/engine/tips';
import { cn } from '@/lib/utils';
import { formatBRL, formatDate, formatMonthShort, formatPercent, pluralize } from '@/lib/format';

/** "Dicas do mês": onde colocar cada parte da divisão, com o cálculo por trás. */
export function MonthlyTipsCard({ tips, market }: { tips: DashboardView['tips']; market: MarketStatus | null }) {
  const noRates = !market?.rates;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lightbulb className="size-4 text-primary" aria-hidden />
          Dicas do mês
        </p>

        {tips.tips.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            As dicas aparecem quando você tocar em <span className="text-foreground">Recebi</span>: elas dizem onde
            colocar cada parte da divisão.
          </p>
        ) : (
          <>
            {noRates && (
              <p className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
                Sem as taxas de mercado agora: as dicas saem sem os números de rendimento. Tente de novo mais tarde.
              </p>
            )}
            <ul className="flex flex-col divide-y divide-border">
              {tips.tips.map((tip) => (
                <TipItem key={tip.id} tip={tip} />
              ))}
            </ul>
          </>
        )}

        {tips.notes.length > 0 && (
          <ul className="flex flex-col gap-2">
            {tips.notes.map((note) => (
              <li key={`${note.rule}-${note.text}`} className="flex flex-col gap-1 text-sm">
                <Badge variant="outline" className="w-fit">
                  {TIP_RULE_LABELS[note.rule]}
                </Badge>
                <span className="text-muted-foreground">{note.text}</span>
              </li>
            ))}
          </ul>
        )}

        <MarketLine market={market} />
        <p className="text-xs text-muted-foreground">{TIPS_DISCLAIMER}</p>
      </CardContent>
    </Card>
  );
}

function TipItem({ tip }: { tip: Tip }) {
  return (
    <li className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Badge variant="secondary" className="w-fit">
            {TIP_RULE_LABELS[tip.rule]}
          </Badge>
          <p className="font-medium">{tip.label}</p>
        </div>
        <p className="shrink-0 font-semibold tabular-nums">{formatBRL(tip.amount)}</p>
      </div>
      <p className="text-sm">{tip.product}</p>
      <p className="text-sm text-muted-foreground">{tip.why}</p>
      {tip.detail && (
        <details className="group text-sm">
          <summary className="cursor-pointer text-primary select-none">Ver o cálculo</summary>
          <div className="mt-2">
            <TipDetailView detail={tip.detail} />
          </div>
        </details>
      )}
    </li>
  );
}

function TipDetailView({ detail }: { detail: TipDetail }) {
  switch (detail.kind) {
    case 'fixed_income':
      return <FixedIncomeDetail detail={detail} />;
    case 'debt':
      return <DebtDetail detail={detail} />;
    case 'portfolio':
      return <PortfolioDetail detail={detail} />;
  }
}

/** "1 mês", "12 meses"; "90 dias" quando não fecha mês. */
function formatTerm(days: number): string {
  const months = Math.round(days / 30.4375);
  if (months >= 1 && Math.abs(months * 30.4375 - days) < 2) return `${months} ${pluralize(months, 'mês', 'meses')}`;
  return `${days} ${pluralize(days, 'dia')}`;
}

function FixedIncomeDetail({ detail }: { detail: Extract<TipDetail, { kind: 'fixed_income' }> }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground">
        {formatBRL(detail.amount)} aplicados por {formatTerm(detail.days)}, já tirando IR, IOF e custódia:
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 pr-2 font-normal">Produto</th>
              <th className="py-1 pr-2 text-right font-normal">Bruto a.a.</th>
              <th className="py-1 pr-2 text-right font-normal">Líquido a.a.</th>
              <th className="py-1 text-right font-normal">Rende</th>
            </tr>
          </thead>
          <tbody>
            {detail.quotes.map((quote) => {
              const chosen = quote.product === detail.chosen;
              return (
                <tr
                  key={quote.product}
                  className={cn('border-t border-border', chosen && 'text-primary', quote.unavailable && 'text-muted-foreground')}
                >
                  <td className="py-1 pr-2">
                    {FIXED_INCOME_LABELS[quote.product]}
                    {quote.unavailable && <span className="block text-xs">{quote.unavailable}</span>}
                  </td>
                  <td className="py-1 pr-2 text-right">{formatPercent(quote.grossAnnual)}</td>
                  <td className="py-1 pr-2 text-right">{formatPercent(quote.netAnnual)}</td>
                  <td className="py-1 text-right">{formatBRL(quote.netGain)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {detail.projection && (
        <p className="text-muted-foreground tabular-nums">
          Em {formatMonthShort(detail.projection.until)}, com os aportes do plano: cerca de{' '}
          <span className="text-foreground">{formatBRL(detail.projection.netBalance)}</span> líquidos (
          {formatBRL(detail.projection.contributed)} aportados, {formatBRL(detail.projection.taxes)} de IR).
        </p>
      )}
    </div>
  );
}

function DebtDetail({ detail }: { detail: Extract<TipDetail, { kind: 'debt' }> }) {
  return (
    <div className="flex flex-col gap-1 tabular-nums">
      <p className="text-muted-foreground">
        Juros do financiamento: <span className="text-foreground">{formatPercent(detail.loanMonthlyRate)} ao mês</span>.
        Renda fixa com liquidez, já sem IR: {formatPercent(detail.investMonthlyRate)} ao mês.
      </p>
      {detail.monthsCut !== null && detail.monthsCut > 0 && (
        <p>
          Esta amortização corta {detail.monthsCut} {pluralize(detail.monthsCut, 'mês', 'meses')} do prazo
          {detail.interestSaved !== null && detail.interestSaved > 0 && (
            <> e economiza {formatBRL(detail.interestSaved)} de juros</>
          )}
          .
        </p>
      )}
    </div>
  );
}

function PortfolioDetail({ detail }: { detail: Extract<TipDetail, { kind: 'portfolio' }> }) {
  const { suggestion, change30d } = detail;
  return (
    <div className="flex flex-col gap-1 tabular-nums">
      {suggestion.quantity > 0 ? (
        <p>
          Comprar {new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(suggestion.quantity)}{' '}
          {pluralize(suggestion.quantity, suggestion.unitLabel)} de {suggestion.ticker} por cerca de{' '}
          {formatBRL(suggestion.spend)}.
        </p>
      ) : (
        <p>Ainda não dá um lote de {suggestion.ticker}: o valor fica juntando nesta parte.</p>
      )}
      <p className="text-muted-foreground">{suggestion.reason}</p>
      {change30d !== null && (
        <p className={cn('text-muted-foreground', change30d <= -OPPORTUNITY_DROP && 'text-destructive')}>
          {suggestion.ticker} em 30 dias: {change30d > 0 ? '+' : ''}
          {formatPercent(change30d, 1)}
        </p>
      )}
    </div>
  );
}

function MarketLine({ market }: { market: MarketStatus | null }) {
  if (!market) return null;
  const parts: string[] = [];
  if (market.rates) {
    const { values, date, freshness } = market.rates;
    parts.push(`Selic ${formatPercent(values.selicAnnual)}`, `CDI ${formatPercent(values.cdiAnnual)}`);
    if (values.ipca12m !== null) parts.push(`IPCA ${formatPercent(values.ipca12m)} em 12 meses`);
    parts.push(freshness === 'fresh' ? `dados de ${formatDate(date)}` : `últimos dados: ${formatDate(date)}`);
  }

  const warnings: string[] = [];
  if (market.brapi === 'no_token') warnings.push('Cotações da bolsa desligadas (falta configurar o BRAPI_TOKEN).');
  else if (market.missingQuotes.length > 0) warnings.push(`Sem cotação agora: ${market.missingQuotes.join(', ')}.`);
  if (market.staleQuotesDate) warnings.push(`Algumas cotações são de ${formatDate(market.staleQuotesDate)}.`);

  if (parts.length === 0 && warnings.length === 0) return null;
  return (
    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground tabular-nums">
      {parts.length > 0 && <p>{parts.join(' · ')}</p>}
      {warnings.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
    </div>
  );
}
