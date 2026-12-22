/** Posição do balão do tour em relação ao elemento destacado. Puro, em pixels da janela. */

export interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export type BalloonSide = 'top' | 'bottom' | 'center';

export interface BalloonPlacement {
  top: number;
  left: number;
  side: BalloonSide;
  /** Posição da seta, a partir da borda esquerda do balão. Null = sem seta. */
  arrowLeft: number | null;
}

/** Distância mínima das bordas da janela. */
export const VIEWPORT_MARGIN = 16;
/** Espaço entre o destaque e o balão (a seta ocupa esse espaço). */
export const BALLOON_GAP = 14;
/** A seta não chega mais perto que isso das pontas do balão (por causa do raio). */
const ARROW_INSET = 24;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Embaixo do alvo quando cabe; senão em cima; senão do lado com mais espaço, preso dentro
 * da janela (alvo mais alto que a tela). Na horizontal, centraliza no alvo sem sair da janela.
 * Sem alvo, centraliza na tela.
 */
export function placeBalloon(target: Rect | null, balloon: Size, viewport: Size): BalloonPlacement {
  const maxTop = viewport.height - balloon.height - VIEWPORT_MARGIN;
  const maxLeft = viewport.width - balloon.width - VIEWPORT_MARGIN;

  if (!target) {
    return {
      top: clamp((viewport.height - balloon.height) / 2, VIEWPORT_MARGIN, maxTop),
      left: clamp((viewport.width - balloon.width) / 2, VIEWPORT_MARGIN, maxLeft),
      side: 'center',
      arrowLeft: null,
    };
  }

  const bottom = target.top + target.height;
  const needed = balloon.height + BALLOON_GAP + VIEWPORT_MARGIN;
  const spaceBelow = viewport.height - bottom;
  const spaceAbove = target.top;

  let side: 'top' | 'bottom';
  if (spaceBelow >= needed) side = 'bottom';
  else if (spaceAbove >= needed) side = 'top';
  else side = spaceBelow >= spaceAbove ? 'bottom' : 'top';

  const idealTop = side === 'bottom' ? bottom + BALLOON_GAP : target.top - BALLOON_GAP - balloon.height;
  const top = clamp(idealTop, VIEWPORT_MARGIN, maxTop);

  const center = target.left + target.width / 2;
  const left = clamp(center - balloon.width / 2, VIEWPORT_MARGIN, maxLeft);

  // Se o balão teve de ser empurrado para cima do alvo, a seta apontaria para o lugar errado.
  const overlaps = side === 'bottom' ? top < bottom : top + balloon.height > target.top;
  const arrowLeft = overlaps ? null : clamp(center - left, ARROW_INSET, balloon.width - ARROW_INSET);

  return { top, left, side, arrowLeft };
}
