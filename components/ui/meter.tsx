import { cn } from 'cn';

interface MeterProps {
  /** Quanto já foi feito (preenchimento forte). */
  value: number;
  /** Quanto está a caminho (preenchimento suave, depois do forte). */
  pending?: number;
  max: number;
  label: string;
  valueText?: string;
  className?: string;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Medidor de progresso: o trilho é um tom escuro do mesmo verde-água do preenchimento.
 * Um vão de 2px separa o feito do pendente.
 */
export function Meter({ value, pending = 0, max, label, valueText, className }: MeterProps) {
  const done = max > 0 ? clamp(value / max) : 0;
  const withPending = max > 0 ? clamp((value + pending) / max) : 0;
  const pendingWidth = Math.max(0, withPending - done);

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      aria-valuetext={valueText}
      className={cn('relative h-2 w-full overflow-hidden rounded-full bg-primary/15', className)}
    >
      {done > 0 && (
        <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${done * 100}%` }} />
      )}
      {pendingWidth > 0 && (
        <div
          className="absolute inset-y-0 rounded-full bg-primary/40"
          style={{
            left: done > 0 ? `calc(${done * 100}% + 2px)` : 0,
            width: done > 0 ? `max(0px, calc(${pendingWidth * 100}% - 2px))` : `${pendingWidth * 100}%`,
          }}
        />
      )}
    </div>
  );
}
