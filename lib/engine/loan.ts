import { addMonths } from './calendar';
import type { Cents, YearMonth } from './types';

/** Converte taxa anual em mensal equivalente: 0.264 a.a. → ~0.01972 a.m. */
export function monthlyRateFromAnnual(annualRate: number): number {
  return (1 + annualRate) ** (1 / 12) - 1;
}

/** Parcela fixa (Tabela Price) para um financiamento. */
export function priceInstallment(principal: Cents, monthlyRate: number, installments: number): Cents {
  if (installments <= 0) throw new RangeError('Número de parcelas deve ser positivo');
  if (monthlyRate === 0) return Math.ceil(principal / installments);
  return Math.round((principal * monthlyRate) / (1 - (1 + monthlyRate) ** -installments));
}

export interface LoanSimulationInput {
  /** Saldo devedor atual. */
  balance: Cents;
  /** Taxa mensal como fração (0.0197 = 1,97% a.m.). */
  monthlyRate: number;
  /** Parcela fixa. Com amortização extra e redução de prazo, ela não muda. */
  installment: Cents;
  /** Amortização extra mensal (redução de prazo). */
  extraAmortization: Cents;
  /** Mês da próxima parcela. */
  startMonth: YearMonth;
  maxMonths?: number;
}

export interface LoanMonth {
  month: YearMonth;
  interest: Cents;
  /** Valor pago de parcela (a última pode ser menor). */
  installment: Cents;
  /** Parte da parcela que abateu o saldo. */
  principal: Cents;
  extra: Cents;
  /** Saldo devedor depois do pagamento. */
  balance: Cents;
}

export interface LoanSimulation {
  schedule: LoanMonth[];
  months: number;
  totalInterest: Cents;
  totalPaid: Cents;
  payoffMonth: YearMonth;
}

/**
 * Simula o financiamento mês a mês: juros sobre o saldo, parcela fixa e
 * amortização extra com redução de prazo. Lança erro se a dívida nunca acabar.
 */
export function simulateLoan(input: LoanSimulationInput): LoanSimulation {
  const { monthlyRate, installment, extraAmortization, startMonth } = input;
  const maxMonths = input.maxMonths ?? 1200;
  if (input.balance < 0 || installment < 0 || extraAmortization < 0) {
    throw new RangeError('Valores do financiamento não podem ser negativos');
  }

  const schedule: LoanMonth[] = [];
  let balance = input.balance;
  let totalInterest = 0;
  let totalPaid = 0;

  while (balance > 0) {
    if (schedule.length >= maxMonths) {
      throw new RangeError('A parcela e a amortização não cobrem os juros: a dívida nunca acaba');
    }
    const interest = Math.round(balance * monthlyRate);
    const paid = Math.min(installment, balance + interest);
    const principal = paid - interest;
    balance -= principal;
    const extra = Math.min(extraAmortization, Math.max(0, balance));
    balance -= extra;

    totalInterest += interest;
    totalPaid += paid + extra;
    schedule.push({
      month: addMonths(startMonth, schedule.length),
      interest,
      installment: paid,
      principal,
      extra,
      balance,
    });
  }

  return {
    schedule,
    months: schedule.length,
    totalInterest,
    totalPaid,
    payoffMonth: schedule.at(-1)?.month ?? addMonths(startMonth, -1),
  };
}
