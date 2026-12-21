import { formatBRL, formatPercent } from '../format';
import type {
  Cents,
  PortfolioChange,
  PortfolioContribution,
  PortfolioPick,
  PortfolioPosition,
  PortfolioSlot,
  PortfolioSuggestion,
} from './types';

/** Queda em 30 dias a partir da qual a parte vira "oportunidade" (10%). */
export const OPPORTUNITY_DROP = 0.1;

/**
 * Caixa para oportunidades: a parte de renda variável (FIIs, Ações, Exterior) que caiu
 * mais de 10% em 30 dias. Só vale com a reserva completa. Se mais de uma caiu, a que
 * caiu mais. Devolve null quando não há oportunidade.
 */
export function pickOpportunity(
  changes: readonly PortfolioChange[],
  positions: readonly PortfolioPosition[],
  reserveComplete: boolean,
): PortfolioChange | null {
  if (!reserveComplete) return null;
  const slots = new Set(positions.filter((position) => position.targetBp > 0).map((position) => position.slot));
  const drops = changes.filter(
    (change) => change.slot !== 'cash' && slots.has(change.slot) && change.change30d <= -OPPORTUNITY_DROP,
  );
  return drops.reduce<PortfolioChange | null>((worst, change) => (!worst || change.change30d < worst.change30d ? change : worst), null);
}

export interface NextSlotOptions {
  /** Oportunidade já filtrada por `pickOpportunity` (null = nenhuma). */
  opportunity?: PortfolioChange | null;
}

/** Ordem do rodízio da carteira. */
export const SLOT_ROTATION: readonly PortfolioSlot[] = ['cash', 'reits', 'equities', 'international'];

export function positionValue(position: PortfolioPosition): Cents {
  return Math.round(position.quantity * position.unitPrice);
}

/** Preço do menor lote comprável (ex.: 1 cota, ou 0,01 título do Tesouro). */
export function lotPrice(position: PortfolioPosition): Cents {
  return Math.ceil(position.unitPrice * position.minFraction);
}

export interface PortfolioGap {
  slot: PortfolioSlot;
  value: Cents;
  /** Valor que a parte teria se estivesse exatamente no alvo. */
  targetValue: Cents;
  /** Quanto falta para a parte chegar ao alvo (0 se já está no alvo ou acima). */
  missing: Cents;
  /** Peso atual na carteira (0 a 1). */
  share: number;
}

/**
 * Distância de cada parte até o alvo, sobre o total investido. Mostra "faltam R$ X em
 * Ações" sem sugerir vender o que passou do alvo (o método rebalanceia pelo aporte).
 */
export function portfolioGaps(positions: readonly PortfolioPosition[]): PortfolioGap[] {
  const values = positions.map((position) => positionValue(position));
  const total = values.reduce((sum, value) => sum + value, 0);
  return positions.map((position, index) => {
    const value = values[index] ?? 0;
    const targetValue = Math.round((total * position.targetBp) / 10_000);
    return {
      slot: position.slot,
      value,
      targetValue,
      missing: Math.max(0, targetValue - value),
      share: total > 0 ? value / total : 0,
    };
  });
}

/** Saldo acumulado na corretora: aportes que ainda não viraram compra. */
export function accumulatedCash(history: PortfolioContribution[]): Cents {
  return Math.max(0, history.reduce((sum, item) => sum + item.amount - item.spent, 0));
}

function rotationAfter(slot: PortfolioSlot | undefined): PortfolioSlot[] {
  if (!slot) return [...SLOT_ROTATION];
  const index = SLOT_ROTATION.indexOf(slot);
  return [...SLOT_ROTATION.slice(index + 1), ...SLOT_ROTATION.slice(0, index + 1)];
}

/**
 * Decide para qual parte da carteira vai o aporte do mês.
 *
 * 1. Caixa para oportunidades: parte que caiu mais de 10% em 30 dias (com a reserva
 *    completa; quem decide é `pickOpportunity`) recebe o aporte do mês.
 * 2. Se no mês anterior o dinheiro ficou acumulando para uma cota, continua na mesma parte.
 * 3. Senão, vai para a parte mais abaixo dos 25% (rebalancear pelo aporte, sem vender).
 * 4. Em empate (ex.: carteira zerada), segue o rodízio Caixa → FIIs → Ações → Exterior.
 * 5. Se o disponível não compra nem um lote, acumula para o mês seguinte.
 */
export function nextPortfolioSlot(
  history: PortfolioContribution[],
  positions: PortfolioPosition[],
  contribution: Cents,
  options: NextSlotOptions = {},
): PortfolioSuggestion {
  if (positions.length === 0) throw new Error('A carteira precisa de pelo menos uma parte');
  if (!Number.isInteger(contribution) || contribution < 0) {
    throw new RangeError('O aporte deve ser um número inteiro de centavos');
  }

  const carry = accumulatedCash(history);
  const available = contribution + carry;
  const last = history.at(-1);
  const bySlot = new Map(positions.map((position) => [position.slot, position]));

  let chosen: PortfolioPosition;
  let reason: string;
  let pick: PortfolioPick;

  const opportunity = options.opportunity ? bySlot.get(options.opportunity.slot) : undefined;
  const accumulatingFor = last && last.spent === 0 && carry > 0 ? bySlot.get(last.slot) : undefined;
  if (opportunity && options.opportunity) {
    chosen = opportunity;
    pick = 'opportunity';
    reason = `${chosen.ticker} caiu ${formatPercent(-options.opportunity.change30d, 0)} em 30 dias e a reserva está completa: o aporte do mês aproveita a queda.`;
  } else if (accumulatingFor) {
    chosen = accumulatingFor;
    pick = 'accumulating';
    reason = `Continua juntando para comprar ${chosen.ticker}.`;
  } else {
    const invested = positions.reduce((sum, position) => sum + positionValue(position), 0);
    const total = invested + available;
    const gaps = positions.map((position) => ({
      position,
      gap: (position.targetBp * total) / 10_000 - positionValue(position),
    }));
    const maxGap = Math.max(...gaps.map((item) => item.gap));
    const tied = gaps.filter((item) => maxGap - item.gap < 1).map((item) => item.position);

    if (tied.length === 1 && tied[0]) {
      chosen = tied[0];
      pick = 'rebalance';
      const share = invested > 0 ? positionValue(chosen) / invested : 0;
      reason = `É a parte mais abaixo dos 25% (hoje em ${formatPercent(share, 0)}).`;
    } else {
      const order = rotationAfter(last?.slot);
      const tiedSlots = new Set(tied.map((position) => position.slot));
      const slot = order.find((candidate) => tiedSlots.has(candidate)) ?? tied[0]?.slot ?? positions[0]!.slot;
      chosen = bySlot.get(slot) ?? positions[0]!;
      pick = 'rotation';
      reason =
        invested === 0 && !last
          ? `Carteira começando: ${chosen.label} abre o rodízio.`
          : `Rodízio: depois de ${last ? (bySlot.get(last.slot)?.label ?? last.slot) : 'a última parte'} vem ${chosen.label}.`;
    }
  }

  return buyWhatFits(chosen, pick, contribution, available, reason, 'acumula para o mês que vem');
}

/** Compra os lotes inteiros que cabem no disponível; o resto fica na corretora. */
function buyWhatFits(
  position: PortfolioPosition,
  pick: PortfolioPick,
  contribution: Cents,
  available: Cents,
  reason: string,
  whenShort: string,
): PortfolioSuggestion {
  const lot = lotPrice(position);
  const lots = lot > 0 ? Math.floor(available / lot) : 0;
  const base = {
    slot: position.slot,
    pick,
    label: position.label,
    ticker: position.ticker,
    unitLabel: position.unitLabel,
    contribution,
    available,
  };

  if (lots === 0) {
    return {
      ...base,
      mode: 'accumulate',
      quantity: 0,
      spend: 0,
      carryOver: available,
      reason: `${reason} O lote mínimo custa ${formatBRL(lot)} e há ${formatBRL(available)}: ${whenShort}.`,
    };
  }

  const quantity = Number((lots * position.minFraction).toFixed(6));
  const spend = Math.min(available, Math.round(quantity * position.unitPrice));
  return { ...base, mode: 'buy', quantity, spend, carryOver: available - spend, reason };
}

// ---------- modo "dividir entre as partes" ----------

/**
 * Divide um valor pelas porcentagens alvo. Partes com 0% ficam de fora. A sobra do
 * arredondamento vai para a primeira parte, e a soma é sempre igual ao valor.
 */
export function splitByTarget<T extends { slot: PortfolioSlot; targetBp: number }>(
  amount: Cents,
  parts: readonly T[],
): Array<{ part: T; amount: Cents }> {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError('O valor deve ser um número inteiro de centavos');
  const weighted = parts.filter((part) => part.targetBp > 0);
  const totalBp = weighted.reduce((sum, part) => sum + part.targetBp, 0);
  if (totalBp === 0) throw new RangeError('A carteira precisa de pelo menos uma parte com alvo acima de 0%');

  const shares = weighted.map((part) => ({ part, amount: Math.floor((amount * part.targetBp) / totalBp) }));
  const first = shares[0];
  if (first) first.amount += amount - shares.reduce((sum, share) => sum + share.amount, 0);
  return shares;
}

/**
 * Quanto cada parte já juntou na corretora e ainda não comprou (modo dividir). Cada parte
 * guarda o próprio dinheiro: o que junta para uma cota cara não é gasto por outra parte.
 * Na troca de modo, o histórico do modo método pode ter usado o saldo de uma parte em
 * outra; aí os saldos são reduzidos na proporção para bater com o que de fato está parado.
 */
export function carryBySlot(history: PortfolioContribution[]): Partial<Record<PortfolioSlot, Cents>> {
  const raw = new Map<PortfolioSlot, Cents>();
  for (const item of history) raw.set(item.slot, (raw.get(item.slot) ?? 0) + item.amount - item.spent);

  const positive = [...raw.entries()].filter(([, value]) => value > 0);
  const claimed = positive.reduce((sum, [, value]) => sum + value, 0);
  const actual = accumulatedCash(history);
  if (claimed <= actual) return Object.fromEntries(positive);

  // Reduz na proporção; a sobra do arredondamento fica com a parte que mais juntou.
  const scaled = positive.map(([slot, value]) => [slot, Math.floor((value * actual) / claimed)] as const);
  const rest = actual - scaled.reduce((sum, [, value]) => sum + value, 0);
  const biggest = positive.reduce((best, entry) => (entry[1] > best[1] ? entry : best), positive[0]!);
  return Object.fromEntries(scaled.map(([slot, value]) => [slot, slot === biggest[0] ? value + rest : value]));
}

/**
 * Modo dividir: cada parte recebe a sua porcentagem do aporte do mês, soma com o que já
 * juntou e compra os lotes inteiros que couberem. A parte que não chega a um lote fica
 * juntando até dar. Devolve uma sugestão por parte com alvo acima de 0%.
 */
export function splitPortfolioContribution(
  history: PortfolioContribution[],
  positions: PortfolioPosition[],
  contribution: Cents,
): PortfolioSuggestion[] {
  if (positions.length === 0) throw new Error('A carteira precisa de pelo menos uma parte');
  if (!Number.isInteger(contribution) || contribution < 0) {
    throw new RangeError('O aporte deve ser um número inteiro de centavos');
  }

  const carry = carryBySlot(history);
  return splitByTarget(contribution, positions).map(({ part, amount }) => {
    const saved = carry[part.slot] ?? 0;
    const share = `${formatPercent(part.targetBp / 10_000, 2)} do aporte vai para ${part.label}.`;
    const reason = saved > 0 ? `${share} Soma com ${formatBRL(saved)} que já estavam juntando.` : share;
    return buyWhatFits(part, 'split', amount, amount + saved, reason, 'fica juntando até dar');
  });
}
