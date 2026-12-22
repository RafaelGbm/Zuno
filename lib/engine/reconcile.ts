/*
 * Saldo real. O app só conhece as transferências; o rendimento (e qualquer movimento
 * feito fora do app) aparece quando a pessoa informa o saldo de verdade. Cada saldo
 * informado vira uma diferença fixa ("offset") em relação ao saldo das transferências
 * naquele momento: saldo real = saldo das transferências + último offset.
 *
 * Serve para dinheiro (centavos: reserva e metas) e para quantidade (cotas da carteira).
 * Puro: as datas entram por parâmetro, como texto ISO (ex.: "2027-01-10T12:00:00.000Z").
 */

/** Transferência feita (pelo app) para o destino. */
export interface Movement {
  at: string;
  amount: number;
}

/** Saldo de verdade informado pela pessoa. */
export interface BalanceReport {
  at: string;
  value: number;
}

export interface ReportOffset extends BalanceReport {
  /** Saldo pelas transferências no momento do saldo informado. */
  book: number;
  /** Saldo informado − saldo pelas transferências. */
  offset: number;
  /** Quanto rendeu (ou mudou fora do app) desde o saldo informado anterior. */
  sincePrevious: number;
}

const time = (iso: string) => Date.parse(iso);

/**
 * Offsets de cada saldo informado, em ordem de data. Uma transferência no mesmo instante
 * do saldo informado conta como já incluída nele.
 */
export function reportOffsets(initial: number, movements: readonly Movement[], reports: readonly BalanceReport[]): ReportOffset[] {
  const sortedMovements = [...movements].sort((a, b) => time(a.at) - time(b.at));
  const sortedReports = [...reports].sort((a, b) => time(a.at) - time(b.at));

  let book = initial;
  let index = 0;
  let previousOffset = 0;
  return sortedReports.map((report) => {
    while (index < sortedMovements.length && time(sortedMovements[index]!.at) <= time(report.at)) {
      book += sortedMovements[index]!.amount;
      index += 1;
    }
    const offset = report.value - book;
    const result = { ...report, book, offset, sincePrevious: offset - previousOffset };
    previousOffset = offset;
    return result;
  });
}

/** Último offset (0 sem saldo informado). */
export function latestOffset(offsets: readonly ReportOffset[]): number {
  return offsets.at(-1)?.offset ?? 0;
}

export interface ReconciledBalance {
  /** Saldo só pelas transferências (inicial + feitas + pendentes). */
  book: number;
  /** Saldo real: o das transferências + o último offset (nunca negativo). */
  real: number;
  /** Rendimento total reconhecido (último offset). */
  gained: number;
  lastReport: ReportOffset | null;
}

/**
 * Saldo de hoje de um destino: o inicial, as transferências feitas e os saldos informados.
 * `pending` soma as transferências pendentes (para o saldo comprometido do motor).
 */
export function reconcileBalance(
  initial: number,
  movements: readonly Movement[],
  reports: readonly BalanceReport[],
  pending = 0,
): ReconciledBalance {
  const offsets = reportOffsets(initial, movements, reports);
  const book = initial + movements.reduce((sum, movement) => sum + movement.amount, 0) + pending;
  const gained = latestOffset(offsets);
  return { book, real: Math.max(0, book + gained), gained, lastReport: offsets.at(-1) ?? null };
}
