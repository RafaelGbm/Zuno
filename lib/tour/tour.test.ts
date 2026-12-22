import { describe, expect, it } from 'vitest';
import { BALLOON_GAP, placeBalloon, VIEWPORT_MARGIN } from './placement';
import { availableSteps, TOUR_STEPS, type TourStep } from './steps';

const PHONE = { width: 375, height: 700 };
const BALLOON = { width: 320, height: 180 };

describe('placeBalloon', () => {
  it('sem alvo, centraliza na tela e não tem seta', () => {
    expect(placeBalloon(null, BALLOON, PHONE)).toEqual({ top: 260, left: 27.5, side: 'center', arrowLeft: null });
  });

  it('coloca embaixo do alvo quando cabe, com a seta no centro do alvo', () => {
    const target = { top: 100, left: 20, width: 100, height: 48 };
    const placed = placeBalloon(target, BALLOON, PHONE);
    expect(placed.side).toBe('bottom');
    expect(placed.top).toBe(148 + BALLOON_GAP);
    expect(placed.left).toBe(VIEWPORT_MARGIN);
    expect(placed.arrowLeft).toBe(70 - VIEWPORT_MARGIN);
  });

  it('vai para cima quando não cabe embaixo', () => {
    const target = { top: 500, left: 0, width: 375, height: 100 };
    const placed = placeBalloon(target, BALLOON, PHONE);
    expect(placed.side).toBe('top');
    expect(placed.top).toBe(500 - BALLOON_GAP - 180);
    expect(placed.arrowLeft).toBe(160);
  });

  it('não sai da janela pela direita', () => {
    const target = { top: 10, left: 330, width: 40, height: 32 };
    const placed = placeBalloon(target, BALLOON, PHONE);
    expect(placed.left).toBe(375 - 320 - VIEWPORT_MARGIN);
    // A seta para no limite da ponta, sem passar do raio do balão.
    expect(placed.arrowLeft).toBe(320 - 24);
  });

  it('alvo mais alto que a tela: o balão fica dentro da janela e sem seta', () => {
    const target = { top: -200, left: 16, width: 343, height: 1200 };
    const placed = placeBalloon(target, BALLOON, PHONE);
    expect(placed.top).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
    expect(placed.top + BALLOON.height).toBeLessThanOrEqual(PHONE.height - VIEWPORT_MARGIN);
    expect(placed.arrowLeft).toBeNull();
  });

  it('balão mais largo que a janela encosta na margem esquerda', () => {
    const placed = placeBalloon(null, { width: 500, height: 100 }, PHONE);
    expect(placed.left).toBe(VIEWPORT_MARGIN);
  });
});

describe('availableSteps', () => {
  const steps: TourStep[] = [
    { id: 'a', target: null, title: 'A', body: '' },
    { id: 'b', target: 'b', title: 'B', body: '' },
    { id: 'c', target: 'c', title: 'C', body: '' },
    { id: 'd', target: null, title: 'D', body: '' },
  ];

  it('pula os alvos que não estão na tela e mantém a ordem', () => {
    expect(availableSteps(steps, (target) => target === 'c').map((step) => step.id)).toEqual(['a', 'c', 'd']);
  });

  it('passos sem alvo sempre aparecem', () => {
    expect(availableSteps(steps, () => false).map((step) => step.id)).toEqual(['a', 'd']);
  });
});

describe('TOUR_STEPS', () => {
  it('começa e termina no meio da tela, com ids únicos', () => {
    expect(TOUR_STEPS[0]?.target).toBeNull();
    expect(TOUR_STEPS.at(-1)?.target).toBeNull();
    expect(new Set(TOUR_STEPS.map((step) => step.id)).size).toBe(TOUR_STEPS.length);
  });
});
