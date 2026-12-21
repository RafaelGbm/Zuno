'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { z } from 'zod';
import { getConfiguredPlan } from '../current-plan';
import { todayIso } from '../dates';
import { getDb } from '../db/client';
import { listIncomeSources } from '../db/plan-repository';
import { addMonths } from '../engine/calendar';
import type { Cents, YearMonth } from '../engine/types';
import { parseBRL } from '../format';
import { recordIncome, type ReceivedItem } from '../income/record-income';
import { loadPlanMarketData } from '../market/snapshot';
import { saveMonthlyTips } from '../dashboard/tips-history';
import { resolveReceiveChoice } from '../income/sources';

export type { ReceivedItem };

type Field = 'amount' | 'origin' | 'receivedOn' | 'referenceMonth';

export type ReceiveState =
  | { status: 'idle' }
  | { status: 'error'; message: string; fieldErrors: Partial<Record<Field, string>> }
  | {
      status: 'success';
      incomeId: string;
      amount: Cents;
      /** Nome da origem, ex.: "Salário completo". */
      label: string;
      referenceMonth: YearMonth;
      items: ReceivedItem[];
      notes: string[];
      completedGoals: string[];
    };

/** Teto de sanidade por entrada (R$ 1 milhão): evita erro de digitação com zeros a mais. */
const MAX_AMOUNT = 100_000_000;

const receiveSchema = z.object({
  amount: z.string().transform((value, ctx) => {
    const cents = parseBRL(value);
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: 'custom', message: 'Digite um valor válido, ex.: 5.000,00' });
      return z.NEVER;
    }
    if (cents > MAX_AMOUNT) {
      ctx.addIssue({ code: 'custom', message: 'Valor alto demais para uma entrada. Confira os zeros.' });
      return z.NEVER;
    }
    return cents;
  }),
  origin: z.string({ message: 'Escolha a origem.' }).min(1, 'Escolha a origem.').max(64),
  receivedOn: z.iso.date({ message: 'Data inválida.' }),
  referenceMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês de referência inválido.'),
});

/** Grava uma entrada, roda o motor e salva a divisão como checklist. */
export async function receiveIncome(_previous: ReceiveState, formData: FormData): Promise<ReceiveState> {
  const parsed = receiveSchema.safeParse({
    amount: String(formData.get('amount') ?? ''),
    origin: formData.get('origin'),
    receivedOn: formData.get('receivedOn'),
    referenceMonth: formData.get('referenceMonth'),
  });

  if (!parsed.success) {
    const fieldErrors: Partial<Record<Field, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as Field | undefined;
      if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return { status: 'error', message: 'Confira os campos destacados.', fieldErrors };
  }

  const { amount, origin, receivedOn, referenceMonth } = parsed.data;
  const today = todayIso();
  if (receivedOn > today) {
    return { status: 'error', message: 'Confira a data.', fieldErrors: { receivedOn: 'A data não pode estar no futuro.' } };
  }
  const todayMonth = today.slice(0, 7);
  if (referenceMonth < addMonths(todayMonth, -12) || referenceMonth > addMonths(todayMonth, 1)) {
    return {
      status: 'error',
      message: 'Confira o mês.',
      fieldErrors: { referenceMonth: 'Use um mês entre o ano passado e o mês que vem.' },
    };
  }

  const planRow = await getConfiguredPlan();
  const resolved = resolveReceiveChoice(origin, await listIncomeSources(getDb(), planRow.id));
  if (!resolved) {
    return { status: 'error', message: 'Confira a origem.', fieldErrors: { origin: 'Essa renda não existe mais. Recarregue a página.' } };
  }

  try {
    // Cotações antes da transação: a busca externa não segura a trava do plano.
    const market = await loadPlanMarketData(getDb(), planRow.id, today);
    const result = await recordIncome(getDb(), planRow.id, { amount, ...resolved, receivedOn, referenceMonth }, market);
    // Histórico das dicas: depois da resposta, sem atrasar nem derrubar o Recebi.
    after(() => saveMonthlyTips({ plan: planRow, today, incomeId: result.incomeId, month: referenceMonth, market }));

    revalidatePath('/');
    return { status: 'success', amount, label: resolved.label, referenceMonth, ...result };
  } catch (error) {
    console.error('[receiveIncome]', error);
    return {
      status: 'error',
      message: 'Não consegui gravar a entrada. Tente de novo em instantes.',
      fieldErrors: {},
    };
  }
}
