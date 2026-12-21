import { ShieldCheck } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Meter } from '@/components/ui/meter';
import type { DashboardView } from '@/lib/dashboard/view';
import { formatBRL, formatMonthShort, formatPercent, pluralize } from '@/lib/format';

/** 3.2 → "3,2 meses"; 1 → "1 mês". */
function formatMonths(months: number): string {
  const text = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(months);
  return `${text} ${pluralize(months, 'mês', 'meses')}`;
}

export function EmergencyCard({ emergency }: { emergency: DashboardView['emergency'] }) {
  const { pace } = emergency;
  const progress = emergency.target > 0 ? Math.min(1, emergency.saved / emergency.target) : 0;
  const pending = Math.max(0, emergency.committed - emergency.saved);
  const complete = emergency.committed >= emergency.target;

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 text-primary" aria-hidden />
          Reserva de emergência
        </p>
        <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
          <span className="text-2xl font-semibold tracking-tight">{formatBRL(emergency.saved)}</span>
          <span className="text-sm text-muted-foreground">de {formatBRL(emergency.target)}</span>
        </p>
        <Meter
          value={emergency.saved}
          pending={pending}
          max={emergency.target}
          label="Progresso da reserva de emergência"
          valueText={`${formatPercent(progress, 0)} da meta`}
        />
        {pace.monthsCovered !== null && (
          <p className="text-sm tabular-nums">
            Cobre {formatMonths(pace.monthsCovered)} de gastos
            {pace.targetMonths !== null && !complete && (
              <span className="text-muted-foreground"> · meta: {formatMonths(pace.targetMonths)}</span>
            )}
          </p>
        )}
        <p className="text-sm text-muted-foreground tabular-nums">
          {complete
            ? 'Reserva completa. A parte dela vai para a meta da vez.'
            : pace.status === 'stalled'
              ? 'Sem aporte mensal para a reserva. Dá para definir um na tela Plano.'
              : `${formatBRL(emergency.monthly)}/mês em Tesouro Selic ou CDB liquidez diária${
                  pace.projectedMonth ? ` · completa em ${formatMonthShort(pace.projectedMonth)}` : ''
                }`}
        </p>
      </CardContent>
    </Card>
  );
}
