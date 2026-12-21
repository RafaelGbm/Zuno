import { CarFront } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Meter } from '@/components/ui/meter';
import type { LoanView } from '@/lib/dashboard/view';
import { formatBRL, formatMonthShort, formatPercent } from '@/lib/format';

export function LoanCard({ loan }: { loan: LoanView }) {
  if (loan.status === 'paid') {
    return (
      <Card>
        <CardContent className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CarFront className="size-4 text-primary" aria-hidden />
            Carro
          </p>
          <p className="text-xl font-semibold">Quitado</p>
        </CardContent>
      </Card>
    );
  }

  const planned = loan.status === 'planned';

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <p className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <CarFront className="size-4 text-primary" aria-hidden />
            Carro
          </span>
          {planned && <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px]">planejado</span>}
        </p>

        {planned ? (
          <>
            <p className="text-sm tabular-nums">
              Financiamento de <strong className="font-semibold">{formatBRL(loan.principal)}</strong> a{' '}
              {formatPercent(loan.monthlyRate)} a.m. · parcela {formatBRL(loan.installment)}
            </p>
            {loan.payoffMonths !== null && loan.baselineMonths !== null && (
              <p className="text-sm text-muted-foreground tabular-nums">
                Amortizando {formatBRL(loan.extraAmortization)}/mês, quita em{' '}
                <strong className="font-semibold text-foreground">{loan.payoffMonths} meses</strong> em vez de{' '}
                {loan.baselineMonths}
                {loan.interestSaved !== null && <> e economiza {formatBRL(loan.interestSaved)} de juros</>}.
              </p>
            )}
          </>
        ) : (
          <>
            <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <span className="text-2xl font-semibold tracking-tight">{formatBRL(loan.balance)}</span>
              <span className="text-sm text-muted-foreground">saldo devedor</span>
            </p>
            <Meter
              value={loan.principal - loan.balance}
              max={loan.principal}
              label="Quanto do financiamento já foi pago"
            />
            <p className="text-sm text-muted-foreground tabular-nums">
              Quitação prevista: {loan.payoffMonth ? formatMonthShort(loan.payoffMonth) : 'sem previsão'}
              {loan.payoffMonths !== null && <> ({loan.payoffMonths} meses)</>}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
