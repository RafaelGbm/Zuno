import { formatBRL, pluralize } from '../format';
import { nextPortfolioSlot, splitPortfolioContribution } from './portfolio';
import type {
  AllocationLine,
  AllocationResult,
  Goal,
  PortfolioChange,
  PortfolioContribution,
  PortfolioMode,
  PortfolioPosition,
  PortfolioSuggestion,
} from './types';

export interface ChecklistItem extends AllocationLine {
  /** Ação a fazer, ex.: "Transferir R$ 3.500 para CDB da meta Entrada do carro". */
  instruction: string;
  /** Preenchido só nas linhas da carteira. */
  portfolio: PortfolioSuggestion | null;
}

export interface ChecklistContext {
  goals: Goal[];
  portfolioHistory: PortfolioContribution[];
  portfolioPositions: PortfolioPosition[];
  portfolioMode: PortfolioMode;
  /**
   * Caixa para oportunidades (de `pickOpportunity`). Só vale no modo método: no modo
   * dividir a divisão não muda, a dica só avisa da queda.
   */
  portfolioOpportunity: PortfolioChange | null;
}

function formatQuantity(quantity: number, unitLabel: string): string {
  const text = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(quantity);
  return `${text} ${pluralize(quantity, unitLabel)}`;
}

export function describePortfolio(suggestion: PortfolioSuggestion, amount: number): string {
  if (suggestion.mode === 'accumulate') {
    return `Deixar ${formatBRL(amount)} na corretora, juntando para comprar ${suggestion.ticker}`;
  }
  const buy = `Comprar ${formatQuantity(suggestion.quantity, suggestion.unitLabel)} de ${suggestion.ticker} (${formatBRL(suggestion.spend)})`;
  return suggestion.carryOver > 0 ? `${buy} e deixar ${formatBRL(suggestion.carryOver)} na corretora` : buy;
}

export function describeLine(line: AllocationLine, goal: Goal | undefined, portfolio: PortfolioSuggestion | null): string {
  const value = formatBRL(line.amount);
  switch (line.destination) {
    case 'expense':
      return `Separar ${value} para ${line.label}`;
    case 'emergency_fund':
      return `Transferir ${value} para a reserva de emergência`;
    case 'portfolio':
      return portfolio ? describePortfolio(portfolio, line.amount) : `Investir ${value} na carteira de longo prazo`;
    case 'goal':
      return `Transferir ${value} para ${goal?.productHint ?? 'a aplicação'} da meta ${line.label}`;
    case 'loan_installment':
      return `Separar ${value} para a parcela do financiamento`;
    case 'loan_costs':
      return `Separar ${value} para os custos do que foi financiado`;
    case 'loan_amortization':
      return `Amortizar ${value} do financiamento (redução de prazo)`;
  }
}

/** Nome do item de uma parte da carteira no modo dividir, ex.: "Carteira · Caixa". */
export function portfolioPartLabel(partLabel: string): string {
  return `Carteira · ${partLabel}`;
}

function portfolioItem(line: AllocationLine, suggestion: PortfolioSuggestion, label: string): ChecklistItem {
  const item = { ...line, amount: suggestion.contribution, label };
  return {
    ...item,
    reason: `${line.reason} ${suggestion.reason}`,
    instruction: describeLine(item, undefined, suggestion),
    portfolio: suggestion,
  };
}

/**
 * Transforma a divisão em checklist: decide a parte da carteira e escreve a instrução de cada
 * linha. No modo dividir, a linha da carteira vira um item por parte (as partes somam o valor
 * da linha; parte sem valor no mês fica de fora).
 */
export function buildChecklist(result: AllocationResult, context: ChecklistContext): ChecklistItem[] {
  const goalsById = new Map(context.goals.map((goal) => [goal.id, goal]));
  return result.lines.flatMap((line): ChecklistItem[] => {
    if (line.destination === 'portfolio') {
      if (context.portfolioMode === 'split') {
        return splitPortfolioContribution(context.portfolioHistory, context.portfolioPositions, line.amount)
          .filter((suggestion) => suggestion.contribution > 0)
          .map((suggestion) => portfolioItem(line, suggestion, portfolioPartLabel(suggestion.label)));
      }
      const suggestion = nextPortfolioSlot(context.portfolioHistory, context.portfolioPositions, line.amount, {
        opportunity: context.portfolioOpportunity,
      });
      return [portfolioItem(line, suggestion, line.label)];
    }
    const goal = line.goalId ? goalsById.get(line.goalId) : undefined;
    return [{ ...line, instruction: describeLine(line, goal, null), portfolio: null }];
  });
}
