import { Badge } from '@/components/ui/badge';
import type { GoalPace } from '@/lib/engine/pace';
import { pluralize } from '@/lib/format';

/** Selo do ritmo da meta. Sem data ou já batida, não mostra nada. Vermelho só para atraso. */
export function PaceBadge({ pace }: { pace: GoalPace }) {
  switch (pace.status) {
    case 'on_track':
      return <Badge className="bg-primary/15 text-primary">No ritmo</Badge>;
    case 'late': {
      const months = pace.monthsLate ?? 0;
      return (
        <Badge variant="destructive">
          Atrasada {months} {pluralize(months, 'mês', 'meses')}
        </Badge>
      );
    }
    case 'stalled':
      return <Badge variant="outline">Sem aporte</Badge>;
    case 'no_date':
    case 'done':
      return null;
  }
}
