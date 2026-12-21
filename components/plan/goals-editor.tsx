'use client';

import { Calculator, Car, PiggyBank } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { priceInstallment } from '@/lib/engine/loan';
import { formatBRL, parseBRL } from '@/lib/format';
import { centsToInput } from '@/lib/money-text';
import {
  emptyLoanForm,
  type FormErrors,
  type GoalForm,
  type LoanForm,
  newKey,
  parseMonthlyRate,
} from '@/lib/plan/form';
import { FormAlert, ItemControls, MoneyField, MonthField, moveItem, Segmented, SuffixField, TextField } from './fields';

interface GoalsEditorProps {
  value: GoalForm[];
  onChange: (value: GoalForm[]) => void;
  errors: FormErrors;
}

export function GoalsEditor({ value, onChange, errors }: GoalsEditorProps) {
  const update = (index: number, patch: Partial<GoalForm>) =>
    onChange(value.map((goal, i) => (i === index ? { ...goal, ...patch } : goal)));
  const hasLoan = value.some((goal) => goal.kind === 'loan_payoff');

  const add = (kind: GoalForm['kind']) =>
    onChange([
      ...value,
      {
        key: newKey('meta'),
        kind,
        name: kind === 'loan_payoff' ? 'Quitar financiamento' : '',
        target: '',
        saved: '',
        plannedEnd: '',
        loan: emptyLoanForm(),
      },
    ]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Uma meta de cada vez, na ordem da lista. Quando uma fecha, a sobra passa para a próxima. Dinheiro com data fica
        em renda fixa, nunca na bolsa.
      </p>
      {errors.goals && <FormAlert>{errors.goals}</FormAlert>}

      {value.length === 0 && (
        <p className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
          Nenhuma meta. Sem metas, o que sobra todo mês vai para a carteira de longo prazo.
        </p>
      )}

      <ol className="flex flex-col gap-3">
        {value.map((goal, index) => (
          <li key={goal.key} className="flex flex-col gap-4 rounded-xl border p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
                  {index + 1}
                </span>
                <Badge variant="secondary">{goal.kind === 'savings' ? 'Juntar dinheiro' : 'Quitar financiamento'}</Badge>
              </div>
              <ItemControls
                name={goal.name || 'meta'}
                index={index}
                count={value.length}
                onMove={(from, to) => onChange(moveItem(value, from, to))}
                onRemove={() => onChange(value.filter((_, i) => i !== index))}
              />
            </div>

            <TextField
              label="Nome da meta"
              placeholder={goal.kind === 'savings' ? 'Ex.: Viagem, Notebook, Entrada do carro' : 'Ex.: Quitação do carro'}
              value={goal.name}
              onChange={(name) => update(index, { name })}
              error={errors[`goals.${index}.name`]}
            />

            {goal.kind === 'savings' ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <MoneyField
                  label="Valor da meta"
                  value={goal.target}
                  onChange={(target) => update(index, { target })}
                  error={errors[`goals.${index}.target`]}
                />
                <MoneyField
                  label="Já tem guardado"
                  value={goal.saved}
                  onChange={(saved) => update(index, { saved })}
                  error={errors[`goals.${index}.saved`]}
                />
                <MonthField
                  label="Quando quer (opcional)"
                  value={goal.plannedEnd}
                  onChange={(plannedEnd) => update(index, { plannedEnd })}
                  error={errors[`goals.${index}.plannedEnd`]}
                />
              </div>
            ) : (
              <LoanFields
                index={index}
                goal={goal}
                errors={errors}
                onChange={(loan) => update(index, { loan })}
                onSavedChange={(saved) => update(index, { saved })}
              />
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => add('savings')} disabled={value.length >= 20}>
          <PiggyBank aria-hidden />
          Meta para juntar dinheiro
        </Button>
        <Button type="button" variant="outline" onClick={() => add('loan_payoff')} disabled={hasLoan || value.length >= 20}>
          <Car aria-hidden />
          Quitar um financiamento
        </Button>
      </div>
      {hasLoan && <p className="text-xs text-muted-foreground">Por enquanto, um financiamento por vez.</p>}
    </div>
  );
}

function LoanFields({
  index,
  goal,
  errors,
  onChange,
  onSavedChange,
}: {
  index: number;
  goal: GoalForm;
  errors: FormErrors;
  onChange: (loan: LoanForm) => void;
  onSavedChange: (saved: string) => void;
}) {
  const { loan } = goal;
  const update = (patch: Partial<LoanForm>) => onChange({ ...loan, ...patch });
  const path = `goals.${index}.loan`;

  // Sugestão de parcela pela Tabela Price, quando os dados permitem.
  const principal = parseBRL(loan.status === 'active' ? loan.balance : loan.principal);
  const rate = parseMonthlyRate(loan.rate, loan.rateUnit);
  const installments = Number(loan.installments);
  const suggestedInstallment =
    principal && rate !== undefined && Number.isInteger(installments) && installments > 0
      ? priceInstallment(principal, rate, installments)
      : null;

  return (
    <div className="flex flex-col gap-4">
      <Segmented
        label="Situação do financiamento"
        value={loan.status}
        onChange={(status) => update({ status })}
        options={[
          { value: 'planned', label: 'Ainda vai começar' },
          { value: 'active', label: 'Já estou pagando' },
        ]}
        className="h-11 self-start"
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          label="Valor financiado"
          value={loan.principal}
          onChange={(principal) => update({ principal })}
          error={errors[`${path}.principal`]}
        />
        {loan.status === 'active' && (
          <MoneyField
            label="Saldo devedor hoje"
            value={loan.balance}
            onChange={(balance) => update({ balance })}
            error={errors[`${path}.balance`]}
            hint="Está no app ou no extrato do banco."
          />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <SuffixField
          label="Taxa de juros"
          suffix={loan.rateUnit === 'month' ? '% ao mês' : '% ao ano'}
          placeholder={loan.rateUnit === 'month' ? '1,97' : '26,4'}
          value={loan.rate}
          onChange={(value) => update({ rate: value })}
          error={errors[`${path}.monthlyRate`]}
        />
        <Segmented
          label="Taxa ao mês ou ao ano"
          value={loan.rateUnit}
          onChange={(rateUnit) => update({ rateUnit })}
          options={[
            { value: 'month', label: 'ao mês' },
            { value: 'year', label: 'ao ano' },
          ]}
          className="h-11"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <SuffixField
          label={loan.status === 'active' ? 'Parcelas que faltam' : 'Número de parcelas'}
          suffix="parcelas"
          inputMode="numeric"
          placeholder="48"
          value={loan.installments}
          onChange={(value) => update({ installments: value })}
          error={errors[`${path}.installments`]}
        />
        <div className="flex flex-col gap-2">
          <MoneyField
            label="Valor da parcela"
            value={loan.installment}
            onChange={(installment) => update({ installment })}
            error={errors[`${path}.installment`]}
          />
          {suggestedInstallment !== null && parseBRL(loan.installment) !== suggestedInstallment && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start text-muted-foreground"
              onClick={() => update({ installment: centsToInput(suggestedInstallment) })}
            >
              <Calculator aria-hidden />
              Calcular: {formatBRL(suggestedInstallment)}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          label="Custos por mês (opcional)"
          value={loan.monthlyCosts}
          onChange={(monthlyCosts) => update({ monthlyCosts })}
          error={errors[`${path}.monthlyCosts`]}
          hint="Seguro, impostos, manutenção do que foi financiado."
        />
        <MonthField
          label={loan.status === 'active' ? 'Mês da próxima parcela' : 'Mês da primeira parcela (opcional)'}
          value={loan.startMonth}
          onChange={(startMonth) => update({ startMonth })}
          error={errors[`${path}.startMonth`]}
        />
      </div>

      <MoneyField
        label="Já guardou para amortizar"
        value={goal.saved}
        onChange={onSavedChange}
        error={errors[`goals.${index}.saved`]}
        hint={
          loan.status === 'planned'
            ? 'Antes de começar, esta meta guarda dinheiro para amortizar. Depois, paga parcela e custos e amortiza o resto com redução de prazo.'
            : 'O que sobra paga parcela e custos e amortiza o resto com redução de prazo.'
        }
      />
    </div>
  );
}
