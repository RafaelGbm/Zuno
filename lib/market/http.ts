import { type FetchLike, MarketFetchError, type MarketSource } from './types';

/** Tempo máximo de cada chamada: API fora do ar não pode travar a tela nem o Recebi. */
export const MARKET_TIMEOUT_MS = 5_000;

/** GET que devolve o JSON ou lança `MarketFetchError` (status fora de 2xx, timeout, JSON inválido). */
export async function fetchJson(
  source: MarketSource,
  url: string,
  fetchImpl: FetchLike,
  headers: Record<string, string> = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json', ...headers },
      cache: 'no-store',
      signal: AbortSignal.timeout(MARKET_TIMEOUT_MS),
    });
  } catch (error) {
    throw new MarketFetchError(`Falha de rede: ${error instanceof Error ? error.message : String(error)}`, source);
  }
  if (!response.ok) throw new MarketFetchError(`Resposta ${response.status}`, source, response.status);
  try {
    return await response.json();
  } catch {
    throw new MarketFetchError('Resposta não é JSON', source, response.status);
  }
}
