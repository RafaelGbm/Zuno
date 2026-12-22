import type { PortfolioChange, PortfolioPosition } from '../engine/types';
import type { MarketData } from './types';

/*
 * Dados de mercado aplicados à carteira. Puro. O preço cadastrado no plano continua
 * valendo para o que não tem cotação (Tesouro Selic, ou sem token da brapi).
 */

/** Cotação do dia de uma parte da carteira (undefined sem cotação). */
export function quoteFor(position: Pick<PortfolioPosition, 'ticker'>, market: MarketData | null) {
  return market?.quotes[position.ticker.trim().toUpperCase()];
}

/** Troca o preço de cada parte pela cotação do dia, quando houver. */
export function withMarketPrices<T extends PortfolioPosition>(positions: readonly T[], market: MarketData | null): T[] {
  return positions.map((position) => {
    const quote = quoteFor(position, market);
    return quote && quote.price > 0 ? { ...position, unitPrice: quote.price } : position;
  });
}

/** Variação em 30 dias de cada parte com cotação (entrada da regra da oportunidade e das dicas). */
export function portfolioChanges(
  positions: readonly PortfolioPosition[],
  market: MarketData | null,
): Array<PortfolioChange & { ticker: string }> {
  return positions.flatMap((position) => {
    const change = quoteFor(position, market)?.change30d;
    return change === null || change === undefined ? [] : [{ slot: position.slot, change30d: change, ticker: position.ticker }];
  });
}
