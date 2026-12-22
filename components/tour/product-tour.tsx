'use client';

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { finishTour } from '@/lib/actions/tour';
import { placeBalloon } from '@/lib/tour/placement';
import { availableSteps, TOUR_STEPS, type TourStep } from '@/lib/tour/steps';

/** Folga do destaque em volta do alvo. */
const SPOTLIGHT_PADDING = 6;

/** Primeiro elemento visível com `data-tour="<target>"` (o menu pode existir duas vezes). */
function findTarget(target: string): HTMLElement | null {
  for (const element of document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)) {
    const rect = element.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return element;
  }
  return null;
}

/**
 * Tour do painel com balões. Aparece até a pessoa concluir ou pular (`plans.tour_seen_at`).
 * Só roda no navegador: os alvos são lidos do DOM depois que o painel está na tela (inclusive
 * vindo de outra página, pelo "Ver o tour de novo"). A posição é escrita
 * direto no estilo (sem estado) para acompanhar a rolagem sem re-render.
 */
export function ProductTour() {
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [closed, setClosed] = useState(false);
  const [, startTransition] = useTransition();

  const spotlightRef = useRef<HTMLDivElement>(null);
  const balloonRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);

  const step = steps?.[index];
  const isFirst = index === 0;
  const isLast = steps !== null && index === steps.length - 1;

  // Um quadro depois de montar, o painel já está desenhado: aí dá para ver quais alvos existem.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSteps(availableSteps(TOUR_STEPS, (target) => findTarget(target) !== null)));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Leva o alvo para a tela e mantém destaque e balão grudados nele (rolagem, resize, cards
  // que terminam de carregar).
  useLayoutEffect(() => {
    if (!step || closed) return;
    const target = step.target ? findTarget(step.target) : null;

    const layout = () => {
      const spotlight = spotlightRef.current;
      const balloon = balloonRef.current;
      const arrow = arrowRef.current;
      if (!spotlight || !balloon || !arrow) return;

      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const raw = target?.getBoundingClientRect() ?? null;
      const rect = raw && {
        top: raw.top - SPOTLIGHT_PADDING,
        left: raw.left - SPOTLIGHT_PADDING,
        width: raw.width + SPOTLIGHT_PADDING * 2,
        height: raw.height + SPOTLIGHT_PADDING * 2,
      };

      // Sem alvo, o destaque vira um ponto no meio: só o escurecido aparece.
      Object.assign(spotlight.style, {
        top: `${rect ? rect.top : viewport.height / 2}px`,
        left: `${rect ? rect.left : viewport.width / 2}px`,
        width: `${rect ? rect.width : 0}px`,
        height: `${rect ? rect.height : 0}px`,
      });

      const placed = placeBalloon(rect, { width: balloon.offsetWidth, height: balloon.offsetHeight }, viewport);
      balloon.style.top = `${placed.top}px`;
      balloon.style.left = `${placed.left}px`;
      balloon.style.visibility = 'visible';
      arrow.dataset.side = placed.arrowLeft === null ? 'center' : placed.side;
      if (placed.arrowLeft !== null) arrow.style.left = `${placed.arrowLeft - 6}px`;
    };

    if (target) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const tall = target.getBoundingClientRect().height > window.innerHeight * 0.6;
      target.scrollIntoView({ block: tall ? 'start' : 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
    layout();

    window.addEventListener('scroll', layout, { capture: true, passive: true });
    window.addEventListener('resize', layout);
    const observer = new ResizeObserver(layout);
    observer.observe(document.body);
    if (balloonRef.current) observer.observe(balloonRef.current);
    return () => {
      window.removeEventListener('scroll', layout, { capture: true });
      window.removeEventListener('resize', layout);
      observer.disconnect();
    };
  }, [step, closed]);

  // Foco no balão a cada passo: o leitor de tela anuncia o título.
  useEffect(() => {
    if (step && !closed) balloonRef.current?.focus({ preventScroll: true });
  }, [step, closed]);

  if (!steps || closed || !step) return null;

  function close() {
    setClosed(true);
    startTransition(async () => {
      const result = await finishTour();
      if (!result.ok) console.error('Não consegui marcar o tour como visto.');
    });
  }

  function next() {
    if (isLast) close();
    else setIndex((current) => current + 1);
  }

  function back() {
    setIndex((current) => Math.max(0, current - 1));
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    // Mantém o Tab dentro do balão enquanto o tour está aberto.
    if (event.key === 'Tab') {
      const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled])'));
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) return;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === event.currentTarget)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  const titleId = `tour-${step.id}-titulo`;
  const bodyId = `tour-${step.id}-texto`;

  return createPortal(
    <>
      {/* Bloqueia cliques no painel enquanto o tour está aberto. */}
      <div className="fixed inset-0 z-[60]" aria-hidden />
      <div
        ref={spotlightRef}
        aria-hidden
        className="pointer-events-none fixed z-[60] rounded-2xl shadow-[0_0_0_9999px_rgb(0_0_0/0.7)] ring-2 ring-primary/70 motion-safe:transition-all motion-safe:duration-300"
      />
      <div
        ref={balloonRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        style={{ visibility: 'hidden' }}
        className="fixed z-[61] flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-2xl outline-none motion-safe:transition-[top,left] motion-safe:duration-300"
      >
        <div
          ref={arrowRef}
          aria-hidden
          className="absolute size-3 rotate-45 border-border bg-card data-[side=bottom]:-top-1.5 data-[side=bottom]:border-t data-[side=bottom]:border-l data-[side=center]:hidden data-[side=top]:-bottom-1.5 data-[side=top]:border-r data-[side=top]:border-b"
        />
        <p className="text-xs text-muted-foreground tabular-nums">
          {index + 1} de {steps.length}
        </p>
        <div className="flex flex-col gap-1.5">
          <h2 id={titleId} className="text-base font-semibold tracking-tight">
            {step.title}
          </h2>
          <p id={bodyId} className="text-sm text-muted-foreground">
            {step.body}
          </p>
        </div>
        <div className="flex items-center justify-between gap-2 pt-1">
          {isLast ? (
            <span />
          ) : (
            <Button variant="ghost" size="sm" onClick={close} className="-ml-2 text-muted-foreground">
              Pular tour
            </Button>
          )}
          <div className="flex items-center gap-2">
            {!isFirst && (
              <Button variant="outline" size="sm" onClick={back}>
                Voltar
              </Button>
            )}
            <Button size="sm" onClick={next}>
              {isFirst ? 'Começar' : isLast ? 'Começar a usar' : 'Próximo'}
            </Button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
