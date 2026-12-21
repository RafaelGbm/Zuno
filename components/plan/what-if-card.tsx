'use client';

import { ArrowRight, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { YearMonth } from '@/lib/engine/types';
import { formatBRL, formatMonthShort, parseBRL, pluralize } from '@/lib/format';
import type { PlanDraft } from '@/lib/plan/draft';
import { type GoalWhatIf, simulatePlan } from '@/lib/plan/simulate';
import { MoneyField } from './fields';

/** Simulador "e se": quanto um aumento ou uma renda extra adiantam as metas. Não grava nada. */
export function WhatIfCard({ draft, fromMonth }: { draft: PlanDraft; fromMonth: YearMonth }) {
  const [raiseText, setRaiseText] = useState('');
  const [extraText, setExtraText] = useState('');
  const monthlyRaise = Math.max(0, parseBRL(raiseText) ?? 0);
  const extraIncome = Math.max(0, parseBRL(extraText) ?? 0);
  const active = monthlyRaise > 0 || extraIncome > 0;

  const simulation = useMemo(
    () => (active ? simulatePlan(draft, fromMonth, { monthlyRaise, extraIncome }) : null),
    [active, draft, fromMonth, monthlyRaise, extraIncome],
  );

  return (
    <Card id="simular" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" aria-hidden />E se…
        </CardTitle>
        <CardDescription>Veja quanto um aumento ou uma renda extra adiantam as metas. É só uma simulação: nada muda no plano.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <MoneyField label="Aumento por mês" value={raiseText} onChange={setRaiseText} hint="Ex.: uma promoção" />
          <MoneyField label="Renda extra agora" value={extraText} onChange={setExtraText} hint="Ex.: 13º, freela, bônus" />
        </div>

        {!simulation ? (
          <p className="text-sm text-muted-foreground">Digite um valor para comparar com o plano de hoje.</p>
        ) : draft.goals.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sem metas: o dinheiro a mais iria para a carteira.</p>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <ul className="flex flex-col gap-1 text-muted-foreground tabular-nums">
              {monthlyRaise > 0 && (
                <li>
                  Com o aumento, as metas recebem <span className="text-foreground">+{formatBRL(simulation.raiseToGoals)}</span>{' '}
                  por mês.
                </li>
              )}
              {extraIncome > 0 && (
                <li>
                  Da renda extra, {formatBRL(simulation.extraToExpenses)} vão para os gastos em % e{' '}
                  <span className="text-foreground">
                    {formatBRL(extraIncome - simulation.extraToExpenses - simulation.extraToPortfolio)}
                  </span>{' '}
                  para as metas
                  {simulation.extraToPortfolio > 0 && <>, e {formatBRL(simulation.extraToPortfolio)} sobram para a carteira</>}.
                </li>
              )}
            </ul>
            <ol className="flex flex-col gap-2 border-t pt-3">
              {simulation.goals.map((goal) => (
                <GoalRow key={goal.goalId} goal={goal} />
              ))}
            </ol>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function GoalRow({ goal }: { goal: GoalWhatIf }) {
  return (
    <li className="flex items-start justify-between gap-3">
      <span>{goal.name}</span>
      <span className="flex flex-col items-end text-right tabular-nums">
        <AfterText goal={goal} />
      </span>
    </li>
  );
}

function AfterText({ goal }: { goal: GoalWhatIf }) {
  if (goal.statusBefore === 'done') return <span className="text-muted-foreground">Já concluída</span>;
  if (goal.statusAfter === 'done') return <span className="text-primary">Concluída com a renda extra</span>;
  if (goal.before === null || goal.after === null) return <span className="text-muted-foreground">Sem previsão</span>;
  return (
    <>
      <span className="flex items-center gap-1">
        <span className="text-muted-foreground">{formatMonthShort(goal.before)}</span>
        <ArrowRight className="size-3.5 text-muted-foreground" aria-label="passa para" />
        {formatMonthShort(goal.after)}
      </span>
      {goal.monthsSooner !== null && goal.monthsSooner > 0 ? (
        <span className="text-xs text-primary">
          {goal.monthsSooner} {pluralize(goal.monthsSooner, 'mês', 'meses')} antes
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">Sem mudança</span>
      )}
    </>
  );
}
