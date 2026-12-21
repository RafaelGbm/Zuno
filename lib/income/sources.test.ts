import { describe, expect, it } from 'vitest';
import { RECEIVE_ALL, RECEIVE_EXTRA, receiveOptions, resolveReceiveChoice } from './sources';

const pj = { id: 'pj', name: 'PJ', amount: 350_000 };
const internship = { id: 'estagio', name: 'Estágio', amount: 150_000 };

describe('receiveOptions', () => {
  it('com duas rendas: salário completo, cada uma e renda extra', () => {
    expect(receiveOptions([pj, internship]).map((option) => [option.value, option.label, option.amount])).toEqual([
      [RECEIVE_ALL, 'Salário completo', 500_000],
      ['pj', 'PJ', 350_000],
      ['estagio', 'Estágio', 150_000],
      [RECEIVE_EXTRA, 'Renda extra', null],
    ]);
  });

  it('com uma renda só, não mostra "salário completo"', () => {
    expect(receiveOptions([pj]).map((option) => option.value)).toEqual(['pj', RECEIVE_EXTRA]);
  });
});

describe('resolveReceiveChoice', () => {
  it('resolve cada escolha em tipo, nome e renda de origem', () => {
    expect(resolveReceiveChoice(RECEIVE_ALL, [pj, internship])).toEqual({ kind: 'salary', label: 'Salário completo', sourceId: null });
    expect(resolveReceiveChoice('estagio', [pj, internship])).toEqual({ kind: 'salary', label: 'Estágio', sourceId: 'estagio' });
    expect(resolveReceiveChoice(RECEIVE_EXTRA, [])).toEqual({ kind: 'extra', label: 'Renda extra', sourceId: null });
  });

  it('recusa renda que não existe (ou "completo" com uma renda só)', () => {
    expect(resolveReceiveChoice('outra', [pj])).toBeNull();
    expect(resolveReceiveChoice(RECEIVE_ALL, [pj])).toBeNull();
  });
});
