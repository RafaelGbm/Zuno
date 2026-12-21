import type { PlanDraft } from './draft';

/**
 * Ponto de encaixe do futuro assistente de IA (ainda não ligado).
 *
 * A pessoa escreve o que quer ("quero juntar 4 mil para uma viagem em julho") e o
 * assistente devolve um PlanDraft alterado. O app então:
 * 1. valida a proposta com `planDraftSchema` (a IA nunca grava direto);
 * 2. mostra o que muda e o efeito calculado pelo motor (`previewPlan`);
 * 3. grava com `savePlanDraft` só quando a pessoa confirma.
 *
 * Contas e escolha de investimento continuam sendo do motor. Qualquer provedor (Claude,
 * Groq...) entra implementando esta interface; nenhuma tela precisa mudar.
 */
export interface PlanAssistant {
  readonly id: string;
  propose(input: PlanAssistantInput): Promise<PlanAssistantReply>;
}

export interface PlanAssistantInput {
  /** Plano atual (só nomes e valores; nada de e-mail ou dados pessoais). */
  draft: PlanDraft;
  message: string;
  /** Data de hoje (YYYY-MM-DD), para entender "julho" ou "daqui a 6 meses". */
  today: string;
}

export type PlanAssistantReply =
  /** Faltou informação: o assistente pergunta de volta. */
  | { kind: 'question'; text: string }
  /** Proposta de plano novo, ainda não validada nem gravada. */
  | { kind: 'proposal'; text: string; draft: unknown };

/** Nenhum provedor configurado por enquanto: as telas mostram só os formulários. */
export function getPlanAssistant(): PlanAssistant | null {
  return null;
}
