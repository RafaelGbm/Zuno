import { describe, expect, it } from 'vitest';
import { formatBRL, formatMonthLong, formatMonthShort, formatPercent, parseBRL } from './format';

/** O Intl usa espaço não separável depois de "R$". */
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('formatBRL', () => {
  it('esconde os centavos quando são zero', () => {
    expect(plain(formatBRL(350_000))).toBe('R$ 3.500');
  });

  it('mostra os centavos quando existem', () => {
    expect(plain(formatBRL(123_456))).toBe('R$ 1.234,56');
    expect(plain(formatBRL(350_000, { alwaysShowCents: true }))).toBe('R$ 3.500,00');
  });
});

describe('parseBRL', () => {
  it.each([
    ['5000', 500_000],
    ['5.000', 500_000],
    ['5.000,00', 500_000],
    ['R$ 1.234,5', 123_450],
    ['1234,56', 123_456],
    ['1234.56', 123_456],
    ['0,99', 99],
  ])('"%s" → %i centavos', (input, expected) => {
    expect(parseBRL(input)).toBe(expected);
  });

  it.each(['', 'abc', '1,2,3', '12,345', '1.23.4'])('"%s" é inválido', (input) => {
    expect(parseBRL(input)).toBeNull();
  });
});

describe('datas e porcentagens', () => {
  it('formata meses em pt-BR', () => {
    expect(formatMonthLong('2027-02')).toBe('Fevereiro de 2027');
    expect(formatMonthShort('2028-05')).toBe('mai/2028');
  });

  it('formata porcentagens', () => {
    expect(plain(formatPercent(0.0197))).toBe('1,97%');
    expect(plain(formatPercent(0.58, 0))).toBe('58%');
  });
});
