/**
 * Passos do tour do painel. Cada passo aponta para um elemento com `data-tour="<target>"`;
 * sem alvo (null), o balão aparece no meio da tela. Alvo que não está na tela é pulado.
 */
export interface TourStep {
  id: string;
  target: string | null;
  title: string;
  body: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'boas-vindas',
    target: null,
    title: 'Bem-vindo ao Zuno',
    body: 'Em poucos passos eu mostro como o app funciona. O Zuno só sugere: ele nunca mexe no seu dinheiro nem pede senha de banco.',
  },
  {
    id: 'recebi',
    target: 'recebi',
    title: 'Toque em Recebi quando o dinheiro cair',
    body: 'Salário ou renda extra: o app divide o valor pelo seu plano, entre gastos, reserva, carteira e metas.',
  },
  {
    id: 'meta',
    target: 'meta',
    title: 'Meta da vez',
    body: 'As metas andam uma de cada vez, na ordem que você escolheu. Quando uma termina, a sobra passa para a próxima.',
  },
  {
    id: 'divisao',
    target: 'divisao',
    title: 'Divisão do mês',
    body: 'Depois do Recebi, a divisão aparece aqui. Fez a transferência no banco? Marque o item como feito.',
  },
  {
    id: 'dicas',
    target: 'dicas',
    title: 'Dicas do mês',
    body: 'Onde colocar cada parte, seguindo o método do Primo Rico. Toque em Saiba mais para ver a regra e o cálculo.',
  },
  {
    id: 'patrimonio',
    target: 'patrimonio',
    title: 'Patrimônio',
    body: 'Tudo o que você juntou, mês a mês. Em Atualizar saldos você informa o saldo real do banco e vê quanto rendeu.',
  },
  {
    id: 'reserva',
    target: 'reserva',
    title: 'Reserva de emergência',
    body: 'Vem primeiro: enquanto não estiver completa, ela recebe a parte dela todo mês.',
  },
  {
    id: 'carteira',
    target: 'carteira',
    title: 'Carteira de longo prazo',
    body: 'Quatro partes de 25%. O aporte do mês vai para a parte que está mais abaixo dos 25%.',
  },
  {
    id: 'historico',
    target: 'historico',
    title: 'Histórico',
    body: 'Cada mês fica guardado aqui: o que entrou, o que foi feito e as dicas da época.',
  },
  {
    id: 'plano',
    target: 'plano',
    title: 'Seu plano',
    body: 'Mude rendas, gastos e metas quando quiser. É lá também que você liga os lembretes e pode ver este tour de novo.',
  },
  {
    id: 'pronto',
    target: null,
    title: 'Tudo pronto',
    body: 'Quando o salário cair, é só tocar em Recebi. O resto o app mostra no caminho.',
  },
];

/** Passos que dá para mostrar: os sem alvo e os com alvo na tela. */
export function availableSteps(steps: readonly TourStep[], isAvailable: (target: string) => boolean): TourStep[] {
  return steps.filter((step) => step.target === null || isAvailable(step.target));
}
