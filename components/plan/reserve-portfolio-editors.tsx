'use client';

import { ChevronDown, Lightbulb } from 'lucide-react';
import { cn } from 'cn';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { splitByTarget } from '@/lib/engine/portfolio';
import type { Cents, PortfolioMode, PortfolioSlot } from '@/lib/engine/types';
import { formatBRL, parseBRL, pluralize } from '@/lib/format';
import { centsToInput } from '@/lib/money-text';
import { type EmergencyFundForm, type FormErrors, parsePercentBp, type PortfolioForm, type SettingsForm } from '@/lib/plan/form';
import { EMERGENCY_MONTHS, suggestedEmergencyTarget } from '@/lib/plan/suggestions';
import { FormAlert, MoneyField, Segmented, SuffixField, SummaryRow, TextField } from './fields';

interface EditorProps<T> {
  value: T;
  onChange: (value: T) => void;
  errors: FormErrors;
}

export function EmergencyFundEditor({
  value,
  onChange,
  errors,
  monthlyExpenses,
  showAfterLoan,
}: EditorProps<EmergencyFundForm> & { monthlyExpenses: Cents; showAfterLoan: boolean }) {
  const update = (patch: Partial<EmergencyFundForm>) => onChange({ ...value, ...patch });
  const suggestion = suggestedEmergencyTarget(monthlyExpenses);
  const saved = parseBRL(value.saved) ?? 0;
  const target = parseBRL(value.target) ?? 0;
  const monthly = parseBRL(value.monthly) ?? 0;
  const gap = Math.max(0, target - saved);
  const months = gap > 0 && monthly > 0 ? Math.ceil(gap / monthly) : null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        A reserva cobre imprevistos e vem antes das metas até ficar completa. Lugar dela: Tesouro Selic ou CDB com
        liquidez diária.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          label="Quanto já tem guardado"
          value={value.saved}
          onChange={(saved) => update({ saved })}
          error={errors['emergencyFund.saved']}
        />
        <MoneyField
          label="Quanto quer ter"
          value={value.target}
          onChange={(target) => update({ target })}
          error={errors['emergencyFund.target']}
        />
      </div>
      {suggestion > 0 && target !== suggestion && (
        <Button
          type="button"
          variant="ghost"
          className="h-auto self-start border border-dashed py-2 text-left whitespace-normal text-muted-foreground"
          onClick={() => update({ target: centsToInput(suggestion) })}
        >
          <Lightbulb className="text-primary" aria-hidden />
          Usar {formatBRL(suggestion)} ({EMERGENCY_MONTHS} meses dos seus gastos)
        </Button>
      )}
      <MoneyField
        label="Quanto guardar por mês"
        value={value.monthly}
        onChange={(monthly) => update({ monthly })}
        error={errors['emergencyFund.monthly']}
        hint={
          gap === 0 && target > 0
            ? 'Reserva completa: a parte dela vai para a meta da vez.'
            : months
              ? `Completa em ${months} ${pluralize(months, 'mês', 'meses')}. Depois, a parte dela vai para a meta da vez.`
              : undefined
        }
      />
      {showAfterLoan && (
        <MoneyField
          label="Meta depois que o financiamento começar (opcional)"
          value={value.targetAfterLoan}
          onChange={(targetAfterLoan) => update({ targetAfterLoan })}
          error={errors['emergencyFund.targetAfterLoan']}
          placeholder="Deixe vazio para manter a mesma"
          hint="Com uma parcela todo mês, vale ter uma reserva maior."
        />
      )}
    </div>
  );
}

const MODE_HINT: Record<PortfolioMode, string> = {
  rebalance:
    'O valor inteiro vai para a parte mais abaixo do alvo. Uma compra por mês, e a carteira se equilibra sozinha, sem vender nada (método).',
  split:
    'Cada parte recebe a sua porcentagem do valor, todo mês. A parte que não der para comprar uma cota fica juntando até dar.',
};

/** Quanto cada parte recebe por mês no modo dividir (vazio se as porcentagens não somam 100%). */
function monthlyByPart(value: PortfolioForm, totalBp: number): Map<PortfolioSlot, Cents> {
  const monthly = parseBRL(value.monthly) ?? 0;
  if (value.mode !== 'split' || monthly <= 0 || totalBp !== 10_000) return new Map();
  const parts = value.parts.map((part) => ({ slot: part.slot, targetBp: parsePercentBp(part.percent) ?? 0 }));
  return new Map(splitByTarget(monthly, parts).map((share) => [share.part.slot, share.amount]));
}

export function PortfolioEditor({ value, onChange, errors }: EditorProps<PortfolioForm>) {
  const [advanced, setAdvanced] = useState(false);
  const updatePart = (index: number, patch: Partial<PortfolioForm['parts'][number]>) =>
    onChange({ ...value, parts: value.parts.map((part, i) => (i === index ? { ...part, ...patch } : part)) });
  const totalBp = value.parts.reduce((sum, part) => sum + (parsePercentBp(part.percent) ?? 0), 0);
  const perPart = monthlyByPart(value, totalBp);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Dinheiro sem data para usar, em 4 partes iguais.</p>
      <MoneyField
        label="Quanto investir por mês"
        value={value.monthly}
        onChange={(monthly) => onChange({ ...value, monthly })}
        error={errors['portfolio.monthly']}
        hint="Pode ser pouco: o app junta até dar para comprar a próxima cota."
      />
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium" aria-hidden>
          Como investir o valor do mês
        </p>
        <Segmented
          label="Como investir o valor do mês"
          value={value.mode}
          onChange={(mode) => onChange({ ...value, mode })}
          options={[
            { value: 'rebalance', label: 'Uma parte por mês' },
            { value: 'split', label: 'Dividir entre as 4' },
          ]}
          className="h-11 w-full sm:w-auto sm:self-start"
        />
        <p className="text-xs text-muted-foreground">{MODE_HINT[value.mode]}</p>
      </div>
      {errors['portfolio.parts'] && <FormAlert>{errors['portfolio.parts']}</FormAlert>}

      <ul className="grid gap-3 sm:grid-cols-2">
        {value.parts.map((part, index) => (
          <li key={part.slot} className="flex flex-col gap-3 rounded-xl border p-3">
            <p className="flex items-baseline justify-between gap-2 text-sm font-medium">
              <span>
                {part.label}
                {!advanced && <span className="font-normal text-muted-foreground"> · {part.percent || '0'}%</span>}
              </span>
              {perPart.has(part.slot) && (
                <span className="text-primary tabular-nums">{formatBRL(perPart.get(part.slot) ?? 0)}/mês</span>
              )}
            </p>
            <TextField
              label="Ativo"
              value={part.ticker}
              maxLength={20}
              onChange={(ticker) => updatePart(index, { ticker })}
              error={errors[`portfolio.parts.${index}.ticker`]}
            />
            <SuffixField
              label="Quanto já tem"
              suffix={pluralize(2, part.unitLabel)}
              placeholder="0"
              value={part.quantity}
              onChange={(quantity) => updatePart(index, { quantity })}
              error={errors[`portfolio.parts.${index}.quantity`]}
            />
            {advanced && (
              <>
                <SuffixField
                  label="Alvo da parte"
                  suffix="%"
                  value={part.percent}
                  onChange={(percent) => updatePart(index, { percent })}
                  error={errors[`portfolio.parts.${index}.targetBp`]}
                />
                <MoneyField
                  label={`Preço de 1 ${part.unitLabel}`}
                  value={part.unitPrice}
                  onChange={(unitPrice) => updatePart(index, { unitPrice })}
                  error={errors[`portfolio.parts.${index}.unitPrice`]}
                  hint="Referência até o app buscar as cotações sozinho."
                />
              </>
            )}
          </li>
        ))}
      </ul>

      <Button
        type="button"
        variant="ghost"
        className="self-start text-muted-foreground"
        aria-expanded={advanced}
        onClick={() => setAdvanced((current) => !current)}
      >
        <ChevronDown className={cn('transition-transform', advanced && 'rotate-180')} aria-hidden />
        {advanced ? 'Esconder porcentagens e preços' : 'Ajustar porcentagens e preços'}
      </Button>
      {advanced && (
        <SummaryRow
          label="Soma das partes"
          value={`${(totalBp / 100).toLocaleString('pt-BR')}%`}
          strong
          tone={totalBp === 10_000 ? 'positive' : 'negative'}
        />
      )}
    </div>
  );
}

export function SettingsEditor({ value, onChange, errors }: EditorProps<SettingsForm>) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SuffixField
        label="Virada do mês"
        suffix="º dia"
        inputMode="numeric"
        value={value.monthTurnDay}
        onChange={(monthTurnDay) => onChange({ ...value, monthTurnDay })}
        error={errors['settings.monthTurnDay']}
        hint="A partir deste dia, a entrada conta para o mês seguinte (ex.: salário do dia 30 conta para o mês que vem)."
      />
      <SuffixField
        label="Dia do salário"
        suffix="º dia"
        inputMode="numeric"
        placeholder="Opcional"
        value={value.payday}
        onChange={(payday) => onChange({ ...value, payday })}
        error={errors['settings.payday']}
        hint="Usado no lembrete do dia do salário. Se cair num dia que o mês não tem, vale o último dia."
      />
      <SuffixField
        label="Rendimento estimado das metas"
        suffix="% ao mês"
        value={value.goalYield}
        onChange={(goalYield) => onChange({ ...value, goalYield })}
        error={errors['settings.goalMonthlyYield']}
        hint="Usado para prever quando cada meta fica pronta. CDB perto de 100% do CDI rende por volta disso."
      />
    </div>
  );
}
