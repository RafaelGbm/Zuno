'use client';

import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { percentOf } from '@/lib/engine/allocate';
import type { Cents } from '@/lib/engine/types';
import { formatBRL, monthName, parseBRL } from '@/lib/format';
import { type ExpenseForm, type FormErrors, type IncomeSourceForm, newKey, parsePercentBp } from '@/lib/plan/form';
import { FormAlert, ItemControls, MoneyField, moveItem, Segmented, SelectField, SuffixField, SummaryRow, TextField } from './fields';

/** Soma de uma lista de valores digitados (inválidos contam zero). */
export function sumMoney(values: string[]): Cents {
  return values.reduce((sum, value) => sum + (parseBRL(value) ?? 0), 0);
}

/** Valor mensal dos gastos digitados (porcentagem sobre a renda informada; conta anual em 1/12). */
export function expensesTotal(expenses: ExpenseForm[], monthlyIncome: Cents): Cents {
  return expenses.reduce((sum, expense) => {
    switch (expense.mode) {
      case 'fixed':
        return sum + (parseBRL(expense.amount) ?? 0);
      case 'percent': {
        const bp = parsePercentBp(expense.percent);
        return sum + (bp === undefined ? 0 : percentOf(monthlyIncome, bp));
      }
      case 'annual':
        return sum + Math.ceil((parseBRL(expense.annualAmount) ?? 0) / 12);
    }
  }, 0);
}

interface ListEditorProps<T> {
  value: T[];
  onChange: (value: T[]) => void;
  errors: FormErrors;
}

export function IncomeSourcesEditor({ value, onChange, errors }: ListEditorProps<IncomeSourceForm>) {
  const update = (index: number, patch: Partial<IncomeSourceForm>) =>
    onChange(value.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const total = sumMoney(value.map((item) => item.amount));

  return (
    <div className="flex flex-col gap-4">
      {errors.incomeSources && <FormAlert>{errors.incomeSources}</FormAlert>}
      <ul className="flex flex-col gap-4">
        {value.map((source, index) => (
          <li key={source.key} className="flex items-start gap-1">
            <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[1fr_12rem]">
              <TextField
                label={value.length > 1 ? `Renda ${index + 1}` : 'De onde vem'}
                placeholder="Ex.: Salário, Estágio, PJ"
                value={source.name}
                onChange={(name) => update(index, { name })}
                error={errors[`incomeSources.${index}.name`]}
              />
              <MoneyField
                label="Quanto cai por mês"
                value={source.amount}
                onChange={(amount) => update(index, { amount })}
                error={errors[`incomeSources.${index}.amount`]}
              />
            </div>
            {value.length > 1 && (
              <div className="pt-6">
                <ItemControls
                  name={source.name || 'renda'}
                  index={index}
                  count={value.length}
                  onRemove={() => onChange(value.filter((_, i) => i !== index))}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="outline"
        className="self-start"
        disabled={value.length >= 10}
        onClick={() => onChange([...value, { key: newKey('renda'), name: '', amount: '' }])}
      >
        <Plus aria-hidden />
        Adicionar outra renda
      </Button>
      <p className="text-xs text-muted-foreground">
        Use o valor líquido, o que cai na conta. Vale-refeição e benefícios ficam de fora.
      </p>
      <SummaryRow label="Renda do mês" value={formatBRL(total)} strong />
    </div>
  );
}

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, index) => {
  const name = monthName(index + 1);
  return { value: String(index + 1), label: name.charAt(0).toUpperCase() + name.slice(1) };
});

/** Quanto a conta anual pede por mês (num mês típico) e o aviso de que o app junta até o vencimento. */
function annualHint(expense: ExpenseForm): string {
  const amount = parseBRL(expense.annualAmount);
  return amount
    ? `≈ ${formatBRL(Math.ceil(amount / 12))} por mês. O app junta o que falta até o vencimento.`
    : 'IPVA, seguro, matrícula: o app junta um pouco por mês até o vencimento.';
}

const QUICK_EXPENSES: ReadonlyArray<{ name: string; mode: ExpenseForm['mode']; percent?: string }> = [
  { name: 'Dízimo', mode: 'percent', percent: '10' },
  { name: 'Aluguel', mode: 'fixed' },
  { name: 'Mercado', mode: 'fixed' },
  { name: 'Transporte', mode: 'fixed' },
  { name: 'Lazer', mode: 'fixed' },
  { name: 'IPVA', mode: 'annual' },
];

export function ExpensesEditor({
  value,
  onChange,
  errors,
  monthlyIncome,
}: ListEditorProps<ExpenseForm> & { monthlyIncome: Cents }) {
  const update = (index: number, patch: Partial<ExpenseForm>) =>
    onChange(value.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const add = (item: Partial<ExpenseForm> = {}) =>
    onChange([
      ...value,
      { key: newKey('gasto'), name: '', mode: 'fixed', amount: '', percent: '', annualAmount: '', dueMonth: '', tracked: false, ...item },
    ]);

  const total = expensesTotal(value, monthlyIncome);
  const left = monthlyIncome - total;
  const names = new Set(value.map((item) => item.name.trim().toLowerCase()));
  const suggestions = QUICK_EXPENSES.filter((item) => !names.has(item.name.toLowerCase()));

  return (
    <div className="flex flex-col gap-4">
      {errors.expenses && <FormAlert>{errors.expenses}</FormAlert>}

      {value.length === 0 && (
        <p className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
          Nenhum gasto cadastrado. Tudo o que sobrar vai para reserva, carteira e metas.
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {value.map((expense, index) => {
          const bp = parsePercentBp(expense.percent);
          const percentHint =
            bp !== undefined && monthlyIncome > 0
              ? `= ${formatBRL(percentOf(monthlyIncome, bp))} por mês. Vale também para renda extra.`
              : 'Vale para toda entrada, inclusive renda extra.';
          return (
            <li key={expense.key} className="flex flex-col gap-3 rounded-xl border p-3">
              <div className="flex items-start gap-1">
                <TextField
                  label="Gasto"
                  placeholder="Ex.: Aluguel"
                  value={expense.name}
                  onChange={(name) => update(index, { name })}
                  error={errors[`expenses.${index}.name`]}
                  className="min-w-0 flex-1"
                />
                <div className="pt-6">
                  <ItemControls
                    name={expense.name || 'gasto'}
                    index={index}
                    count={value.length}
                    onMove={(from, to) => onChange(moveItem(value, from, to))}
                    onRemove={() => onChange(value.filter((_, i) => i !== index))}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-end">
                <Segmented
                  label={`Como informar ${expense.name || 'o gasto'}`}
                  value={expense.mode}
                  onChange={(mode) => update(index, { mode })}
                  options={[
                    { value: 'fixed', label: 'Por mês' },
                    { value: 'percent', label: '% da renda' },
                    { value: 'annual', label: 'Por ano' },
                  ]}
                  className="h-11 self-end"
                />
                {expense.mode === 'fixed' && (
                  <MoneyField
                    label="Valor por mês"
                    value={expense.amount}
                    onChange={(amount) => update(index, { amount })}
                    error={errors[`expenses.${index}.amount`]}
                  />
                )}
                {expense.mode === 'percent' && (
                  <SuffixField
                    label="Porcentagem de cada entrada"
                    suffix="%"
                    placeholder="10"
                    value={expense.percent}
                    onChange={(percent) => update(index, { percent })}
                    error={errors[`expenses.${index}.percentBp`]}
                    hint={percentHint}
                  />
                )}
              </div>
              {expense.mode === 'annual' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <MoneyField
                    label="Valor do ano"
                    value={expense.annualAmount}
                    onChange={(annualAmount) => update(index, { annualAmount })}
                    error={errors[`expenses.${index}.annualAmount`]}
                    hint={annualHint(expense)}
                  />
                  <SelectField
                    label="Vence em"
                    value={expense.dueMonth}
                    onChange={(dueMonth) => update(index, { dueMonth })}
                    error={errors[`expenses.${index}.dueMonth`]}
                    placeholder="Escolha o mês"
                    options={MONTH_OPTIONS}
                  />
                </div>
              )}
              {expense.mode !== 'annual' && (
                <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                  <Checkbox
                    checked={expense.tracked}
                    onCheckedChange={(checked) => update(index, { tracked: checked === true })}
                    className="mt-0.5"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span>Acompanhar quanto gastou</span>
                    <span className="text-xs text-muted-foreground">
                      No fim do mês você informa o total e o app compara com o planejado.
                    </span>
                  </span>
                </label>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => add()} disabled={value.length >= 30}>
          <Plus aria-hidden />
          Adicionar gasto
        </Button>
        {suggestions.map((item) => (
          <Button
            key={item.name}
            type="button"
            variant="ghost"
            className="border border-dashed text-muted-foreground"
            disabled={value.length >= 30}
            onClick={() => add({ name: item.name, mode: item.mode, percent: item.percent ?? '' })}
          >
            <Plus aria-hidden />
            {item.name}
            {item.percent ? ` ${item.percent}%` : ''}
          </Button>
        ))}
      </div>

      <div className="flex flex-col gap-1.5 rounded-xl bg-muted/40 px-4 py-3">
        <SummaryRow label="Gastos do mês" value={formatBRL(total)} />
        <SummaryRow
          label="Sobra para reserva, carteira e metas"
          value={formatBRL(left)}
          strong
          tone={left < 0 ? 'negative' : 'positive'}
        />
      </div>
    </div>
  );
}
