'use client';

import { Check, LoaderCircle, Pencil } from 'lucide-react';
import { cn } from 'cn';
import { useRef, useState, useTransition } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { savePlanSection } from '@/lib/actions/plan';
import { splitByTarget } from '@/lib/engine/portfolio';
import { formatBRL, formatMonthShort, monthName } from '@/lib/format';
import { draftBudget, expenseMonthlyAmount, type PlanDraft, type PlanSection } from '@/lib/plan/draft';
import { bpToInput, type FormErrors, monthlyRateToInput, parseSectionInPlan, type PlanForm, toPlanForm } from '@/lib/plan/form';
import { FormAlert, SummaryRow } from './fields';
import { GoalsEditor } from './goals-editor';
import { ExpensesEditor, IncomeSourcesEditor } from './income-expenses-editors';
import { EmergencyFundEditor, PortfolioEditor, SettingsEditor } from './reserve-portfolio-editors';

/** Tela Plano: resumo de cada parte do plano, com edição por bloco. */
export function PlanEditor({ draft }: { draft: PlanDraft }) {
  const budget = draftBudget(draft);
  const hasLoan = draft.goals.some((goal) => goal.kind === 'loan_payoff');
  const { portfolio } = draft;
  const perPart =
    portfolio.mode === 'split' && portfolio.monthly > 0
      ? new Map(splitByTarget(portfolio.monthly, portfolio.parts).map((share) => [share.part.slot, share.amount]))
      : null;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle>Todo mês</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
          <SummaryRow label="Renda" value={formatBRL(budget.income)} />
          <SummaryRow label="Gastos" value={formatBRL(budget.expenses)} />
          <SummaryRow label="Reserva de emergência" value={formatBRL(budget.emergencyFund)} />
          <SummaryRow label="Carteira" value={formatBRL(budget.portfolio)} />
          <div className="sm:col-span-2 sm:mt-1 sm:border-t sm:pt-2.5">
            <SummaryRow
              label={draft.goals.length > 0 ? 'Sobra para as metas' : 'Sobra (vai para a carteira)'}
              value={formatBRL(budget.goals)}
              strong
              tone={budget.goals < 0 ? 'negative' : 'positive'}
            />
          </div>
        </CardContent>
      </Card>

      <EditableSection
        section="incomeSources"
        title="Rendas"
        draft={draft}
        summary={
          <>
            {draft.incomeSources.map((source) => (
              <SummaryRow key={source.id ?? source.name} label={source.name} value={formatBRL(source.amount)} />
            ))}
            <Total label="Renda do mês" value={formatBRL(budget.income)} />
          </>
        }
        editor={(props) => <IncomeSourcesEditor {...props} />}
      />

      <EditableSection
        section="expenses"
        title="Gastos"
        draft={draft}
        summary={
          draft.expenses.length === 0 ? (
            <Empty>Nenhum gasto cadastrado. Tudo o que sobra vai para reserva, carteira e metas.</Empty>
          ) : (
            <>
              {draft.expenses.map((expense) => (
                <SummaryRow
                  key={expense.id ?? expense.name}
                  label={
                    expense.mode === 'percent'
                      ? `${expense.name} (${bpToInput(expense.percentBp)}%)`
                      : expense.mode === 'annual'
                        ? `${expense.name} (${formatBRL(expense.annualAmount)} em ${monthName(expense.dueMonth)})`
                        : expense.name
                  }
                  value={formatBRL(expenseMonthlyAmount(expense, budget.income))}
                />
              ))}
              <Total label="Gastos do mês" value={formatBRL(budget.expenses)} />
            </>
          )
        }
        editor={(props) => <ExpensesEditor {...props} monthlyIncome={budget.income} />}
      />

      <EditableSection
        section="emergencyFund"
        title="Reserva de emergência"
        draft={draft}
        summary={
          <>
            <SummaryRow
              label="Meta"
              value={draft.emergencyFund.target === 0 ? 'Sem meta' : formatBRL(draft.emergencyFund.target)}
            />
            {draft.emergencyFund.targetAfterLoan !== null && (
              <SummaryRow label="Meta com o financiamento" value={formatBRL(draft.emergencyFund.targetAfterLoan)} />
            )}
            <SummaryRow label="Guardado antes do app" value={formatBRL(draft.emergencyFund.saved)} />
            <Total label="Por mês" value={formatBRL(draft.emergencyFund.monthly)} />
          </>
        }
        editor={(props) => (
          <EmergencyFundEditor {...props} monthlyExpenses={budget.expenses} showAfterLoan={hasLoan} />
        )}
      />

      <EditableSection
        section="portfolio"
        title="Carteira de longo prazo"
        draft={draft}
        summary={
          <>
            {portfolio.parts.map((part) => (
              <SummaryRow
                key={part.slot}
                label={`${part.label} · ${part.ticker}`}
                value={
                  perPart
                    ? `${bpToInput(part.targetBp)}% · ${formatBRL(perPart.get(part.slot) ?? 0)}`
                    : `${bpToInput(part.targetBp)}%`
                }
              />
            ))}
            <Total label="Por mês" value={formatBRL(portfolio.monthly)} />
            <p className="text-xs text-muted-foreground">
              {portfolio.mode === 'split'
                ? 'Dividido entre as partes pelas porcentagens, todo mês.'
                : 'Todo mês, o valor inteiro vai para a parte mais abaixo do alvo.'}
            </p>
          </>
        }
        editor={(props) => <PortfolioEditor {...props} />}
      />

      <EditableSection
        section="goals"
        title="Metas"
        draft={draft}
        className="md:col-span-2"
        summary={
          draft.goals.length === 0 ? (
            <Empty>Nenhuma meta. O que sobra todo mês vai para a carteira.</Empty>
          ) : (
            <ol className="flex flex-col gap-2.5">
              {draft.goals.map((goal, index) => (
                <li key={goal.id ?? goal.name} className="flex items-start justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-start gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">{index + 1}.</span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{goal.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {goal.kind === 'savings'
                          ? goal.plannedEnd
                            ? `Até ${formatMonthShort(goal.plannedEnd)}`
                            : 'Sem data'
                          : goal.loan.status === 'active'
                            ? `Financiamento em andamento · parcela de ${formatBRL(goal.loan.installment)}`
                            : `Financiamento a começar · parcela de ${formatBRL(goal.loan.installment)}`}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {goal.kind === 'savings' ? (
                      formatBRL(goal.target)
                    ) : (
                      <Badge variant="secondary">
                        {formatBRL(goal.loan.status === 'active' ? goal.loan.balance : goal.loan.principal)}
                      </Badge>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          )
        }
        editor={(props) => <GoalsEditor {...props} />}
      />

      <EditableSection
        section="settings"
        title="Ajustes"
        draft={draft}
        className="md:col-span-2"
        summary={
          <div className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
            <SummaryRow label="Virada do mês" value={`Dia ${draft.settings.monthTurnDay}`} />
            <SummaryRow
              label="Dia do salário"
              value={draft.settings.payday == null ? 'Não informado' : `Dia ${draft.settings.payday}`}
            />
            <SummaryRow
              label="Rendimento estimado das metas"
              value={`${monthlyRateToInput(draft.settings.goalMonthlyYield)}% ao mês`}
            />
          </div>
        }
        editor={(props) => <SettingsEditor {...props} />}
      />
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-1 border-t pt-2.5">
      <SummaryRow label={label} value={value} strong />
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

interface EditorRenderProps<K extends PlanSection> {
  value: PlanForm[K];
  onChange: (value: PlanForm[K]) => void;
  errors: FormErrors;
}

interface EditableSectionProps<K extends PlanSection> {
  section: K;
  title: string;
  draft: PlanDraft;
  summary: React.ReactNode;
  editor: (props: EditorRenderProps<K>) => React.ReactNode;
  className?: string;
}

/** Bloco do plano: mostra o resumo; em "Editar", abre o editor e salva só esta parte. */
function EditableSection<K extends PlanSection>({ section, title, draft, summary, editor, className }: EditableSectionProps<K>) {
  const [form, setForm] = useState<PlanForm[K] | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const contentRef = useRef<HTMLDivElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const headingId = `plano-${section}`;

  const startEditing = () => {
    setForm(toPlanForm(draft)[section]);
    setErrors({});
    setServerError(null);
    setSaved(false);
  };

  const stopEditing = () => {
    setForm(null);
    setErrors({});
    setServerError(null);
    requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const focusFirstInvalid = () =>
    requestAnimationFrame(() => {
      const invalid = contentRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
      invalid?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (invalid?.matches('input')) invalid.focus({ preventScroll: true });
    });

  const save = () => {
    if (!form) return;
    const parsed = parseSectionInPlan(section, form, draft);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      focusFirstInvalid();
      return;
    }
    setErrors({});
    setServerError(null);
    startTransition(async () => {
      const result = await savePlanSection(section, parsed.value);
      if (result.ok) {
        setSaved(true);
        stopEditing();
      } else {
        setServerError(result.error);
        focusFirstInvalid();
      }
    });
  };

  const editing = form !== null;

  return (
    <Card role="region" className={cn(editing && 'border-primary/40 md:col-span-2', className)} aria-labelledby={headingId}>
      <CardHeader className="grid-cols-[1fr_auto] items-center">
        <CardTitle id={headingId} className="flex items-center gap-2">
          {title}
          {saved && !editing && (
            <span className="flex items-center gap-1 text-xs font-normal text-primary" role="status">
              <Check className="size-3.5" aria-hidden />
              Salvo
            </span>
          )}
        </CardTitle>
        {!editing && (
          <Button
            ref={editButtonRef}
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={startEditing}
            aria-label={`Editar ${title.toLowerCase()}`}
          >
            <Pencil aria-hidden />
            Editar
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {editing ? (
          <form
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <div ref={contentRef} className="flex flex-col gap-4">
              {errors[''] && <FormAlert>{errors['']}</FormAlert>}
              {editor({ value: form, onChange: (value) => setForm(value), errors })}
              {serverError && <FormAlert>{serverError}</FormAlert>}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
              <Button type="button" variant="ghost" onClick={stopEditing} disabled={pending}>
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Check aria-hidden />}
                {pending ? 'Salvando…' : 'Salvar'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-1.5">{summary}</div>
        )}
      </CardContent>
    </Card>
  );
}
