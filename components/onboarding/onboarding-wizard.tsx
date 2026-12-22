'use client';

import { ArrowLeft, ArrowRight, Check, LoaderCircle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { GoalsEditor } from '@/components/plan/goals-editor';
import { ExpensesEditor, expensesTotal, IncomeSourcesEditor, sumMoney } from '@/components/plan/income-expenses-editors';
import { FormAlert, SuffixField } from '@/components/plan/fields';
import { PlanSummary } from '@/components/plan/plan-summary';
import { EmergencyFundEditor, PortfolioEditor } from '@/components/plan/reserve-portfolio-editors';
import { Button } from '@/components/ui/button';
import { Meter } from '@/components/ui/meter';
import { completeOnboarding } from '@/lib/actions/plan';
import { referenceMonthFor } from '@/lib/engine/calendar';
import type { Cents } from '@/lib/engine/types';
import { formatBRL, parseBRL } from '@/lib/format';
import type { PlanSection } from '@/lib/plan/draft';
import { type FormErrors, type PlanForm, parsePlanForm, startingPlanForm } from '@/lib/plan/form';
import { previewPlan } from '@/lib/plan/preview';
import { turnDayForPayday } from '@/lib/plan/suggestions';

type StepId = 'renda' | 'gastos' | 'reserva' | 'carteira' | 'metas' | 'resumo';

interface Step {
  id: StepId;
  title: string;
  description?: string;
  sections: PlanSection[];
}

const STEPS: readonly Step[] = [
  {
    id: 'renda',
    title: 'Quanto entra por mês?',
    description: 'Some as rendas que caem todo mês: salário, estágio, PJ. Renda extra você lança na hora em que cair.',
    sections: ['incomeSources', 'settings'],
  },
  {
    id: 'gastos',
    title: 'Para onde vai o dinheiro todo mês?',
    description:
      'Contas e tudo o que você separa todo mês: aluguel, mercado, um hobby, dízimo. Pode ser valor fixo ou uma porcentagem de cada entrada.',
    sections: ['expenses'],
  },
  { id: 'reserva', title: 'Reserva de emergência', sections: ['emergencyFund'] },
  {
    id: 'carteira',
    title: 'Investimento de longo prazo',
    description: 'Se ainda não quiser investir, deixe o valor por mês vazio. Dá para começar depois.',
    sections: ['portfolio'],
  },
  {
    id: 'metas',
    title: 'O que você quer conquistar?',
    description: 'Uma viagem, um carro, quitar um financiamento. Pode pular e cadastrar depois.',
    sections: ['goals'],
  },
  {
    id: 'resumo',
    title: 'Confira o plano',
    description: 'É assim que o app vai dividir o próximo salário. Tudo pode ser mudado depois, na tela Plano.',
    sections: [],
  },
];

const PAYDAY_ERROR = 'Use um dia de 1 a 31.';

function parsePayday(input: string): number | null | undefined {
  if (input.trim() === '') return null;
  const day = Number(input);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : undefined;
}

/** O que sobra da renda depois das seções preenchidas até este passo (null = passo sem conta). */
function leftAfter(stepId: StepId, form: PlanForm): { left: Cents; message: string } | null {
  const income = sumMoney(form.incomeSources.map((source) => source.amount));
  const expenses = expensesTotal(form.expenses, income);
  const reserve = parseBRL(form.emergencyFund.monthly) ?? 0;
  const portfolio = parseBRL(form.portfolio.monthly) ?? 0;
  switch (stepId) {
    case 'gastos':
      return { left: income - expenses, message: 'Os gastos passam da renda' };
    case 'reserva':
      return { left: income - expenses - reserve, message: 'Gastos e reserva passam da renda' };
    case 'carteira':
      return { left: income - expenses - reserve - portfolio, message: 'Gastos, reserva e carteira passam da renda' };
    default:
      return null;
  }
}

const belongsTo = (key: string, sections: readonly PlanSection[]) =>
  sections.some((section) => key === section || key.startsWith(`${section}.`));

function validateStep(step: Step, form: PlanForm, payday: string): FormErrors {
  const errors: FormErrors = {};
  const parsed = parsePlanForm(form);
  if (!parsed.ok) {
    for (const [key, message] of Object.entries(parsed.errors)) {
      if (belongsTo(key, step.sections)) errors[key] = message;
    }
  }
  if (step.id === 'renda' && parsePayday(payday) === undefined) errors.payday = PAYDAY_ERROR;
  const budget = leftAfter(step.id, form);
  if (budget && budget.left < 0) errors[''] = `${budget.message} em ${formatBRL(-budget.left)} por mês.`;
  return errors;
}

/** Passo onde corrigir um erro do plano inteiro (o geral é o de orçamento: carteira, o último com valores). */
function stepForError(key: string): number {
  const index = STEPS.findIndex((step) => belongsTo(key, step.sections));
  return index === -1 ? STEPS.findIndex((step) => step.id === 'carteira') : index;
}

export function OnboardingWizard({ today }: { today: string }) {
  const [form, setForm] = useState<PlanForm>(startingPlanForm);
  const [payday, setPayday] = useState('');
  const [stepIndex, setStepIndex] = useState(0);
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  const step = STEPS[stepIndex] ?? STEPS[0]!;
  const isLast = stepIndex === STEPS.length - 1;
  const monthlyIncome = sumMoney(form.incomeSources.map((source) => source.amount));
  const monthlyExpenses = expensesTotal(form.expenses, monthlyIncome);

  // Novo passo: volta ao topo e leva o foco ao título (leitor de tela anuncia o passo).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus();
  }, [stepIndex]);

  const final = useMemo(() => (step.id === 'resumo' ? parsePlanForm(form) : null), [step.id, form]);
  const preview = useMemo(() => {
    if (!final?.ok) return null;
    return previewPlan(final.value, referenceMonthFor(today, final.value.settings.monthTurnDay));
  }, [final, today]);

  const update = <K extends keyof PlanForm>(section: K, value: PlanForm[K]) => {
    setForm((current) => ({ ...current, [section]: value }));
    setServerError(null);
  };

  const changePayday = (value: string) => {
    setPayday(value);
    const day = parsePayday(value);
    if (typeof day === 'number') {
      update('settings', { ...form.settings, monthTurnDay: String(turnDayForPayday(day)), payday: String(day) });
    }
  };

  const focusFirstInvalid = () =>
    requestAnimationFrame(() => {
      const invalid = contentRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
      invalid?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (invalid?.matches('input')) invalid.focus({ preventScroll: true });
    });

  const goNext = () => {
    const stepErrors = validateStep(step, form, payday);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) {
      focusFirstInvalid();
      return;
    }
    setStepIndex((index) => Math.min(index + 1, STEPS.length - 1));
  };

  const goBack = () => {
    setErrors({});
    setServerError(null);
    setStepIndex((index) => Math.max(index - 1, 0));
  };

  const finish = () => {
    if (!final?.ok) return;
    setServerError(null);
    startTransition(async () => {
      const result = await completeOnboarding(final.value);
      // Deu certo = o servidor redireciona para o painel.
      if (!result.ok) setServerError(result.error);
    });
  };

  const turnDay = Number(form.settings.monthTurnDay);
  const paydayValue = parsePayday(payday);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">
          Passo {stepIndex + 1} de {STEPS.length}
        </p>
        <Meter
          value={stepIndex + 1}
          max={STEPS.length}
          label="Progresso das perguntas"
          valueText={`Passo ${stepIndex + 1} de ${STEPS.length}`}
        />
      </div>

      <form
        className="flex flex-1 flex-col gap-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (isLast) finish();
          else goNext();
        }}
      >
        <header className="flex flex-col gap-2">
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">
            {step.title}
          </h1>
          {step.description && <p className="text-sm text-muted-foreground">{step.description}</p>}
        </header>

        <div ref={contentRef} className="flex flex-col gap-6">
          {errors[''] && <FormAlert>{errors['']}</FormAlert>}

          {step.id === 'renda' && (
            <>
              <IncomeSourcesEditor
                value={form.incomeSources}
                onChange={(value) => update('incomeSources', value)}
                errors={errors}
              />
              <SuffixField
                label="Em que dia o salário costuma cair? (opcional)"
                suffix="do mês"
                inputMode="numeric"
                placeholder="5"
                value={payday}
                onChange={changePayday}
                error={errors.payday}
                hint={
                  paydayValue === null || paydayValue === undefined
                    ? `Sem resposta, o mês vira no dia ${turnDay}: o que entrar a partir dele conta para o mês seguinte.`
                    : turnDay > paydayValue
                      ? `O salário do dia ${paydayValue} conta para o próprio mês.`
                      : `O salário do dia ${paydayValue} conta para o mês seguinte (a virada é no dia ${turnDay}).`
                }
              />
            </>
          )}

          {step.id === 'gastos' && (
            <ExpensesEditor
              value={form.expenses}
              onChange={(value) => update('expenses', value)}
              errors={errors}
              monthlyIncome={monthlyIncome}
            />
          )}

          {step.id === 'reserva' && (
            <EmergencyFundEditor
              value={form.emergencyFund}
              onChange={(value) => update('emergencyFund', value)}
              errors={errors}
              monthlyExpenses={monthlyExpenses}
              showAfterLoan={false}
            />
          )}

          {step.id === 'carteira' && (
            <PortfolioEditor value={form.portfolio} onChange={(value) => update('portfolio', value)} errors={errors} />
          )}

          {step.id === 'metas' && (
            <GoalsEditor value={form.goals} onChange={(value) => update('goals', value)} errors={errors} />
          )}

          {step.id === 'resumo' &&
            (final && !final.ok ? (
              <div className="flex flex-col gap-3">
                <FormAlert>{Object.values(final.errors)[0] ?? 'Confira as respostas.'}</FormAlert>
                <Button
                  type="button"
                  variant="outline"
                  className="self-start"
                  onClick={() => {
                    const key = Object.keys(final.errors)[0] ?? '';
                    setErrors(final.errors);
                    setStepIndex(stepForError(key));
                  }}
                >
                  <ArrowLeft aria-hidden />
                  Corrigir
                </Button>
              </div>
            ) : (
              preview && <PlanSummary preview={preview} />
            ))}

          {serverError && <FormAlert>{serverError}</FormAlert>}
        </div>

        <div className="sticky bottom-0 -mx-4 mt-auto flex items-center justify-between gap-3 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:px-0">
          {stepIndex > 0 ? (
            <Button type="button" variant="ghost" size="xl" onClick={goBack} disabled={pending}>
              <ArrowLeft aria-hidden />
              Voltar
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" size="xl" disabled={pending || (isLast && !final?.ok)}>
            {isLast ? (
              <>
                {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Check aria-hidden />}
                {pending ? 'Salvando…' : 'Começar a usar'}
              </>
            ) : (
              <>
                Continuar
                <ArrowRight aria-hidden />
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
