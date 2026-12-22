import type { ReactNode } from "react";

export interface BarItem {
  id: string;
  label: ReactNode;
  value: number;
  /** Détail lu au survol et par les lecteurs d'écran. */
  detail?: string;
}

interface DivergingBarsProps {
  label: string;
  items: readonly BarItem[];
  format: (value: number) => string;
}

/** Barres horizontales autour de zéro : à droite ce qui gagne, à gauche ce qui perd. Le signe est toujours écrit. */
export function DivergingBars({ label, items, format }: DivergingBarsProps) {
  const max = Math.max(1e-9, ...items.map((item) => Math.abs(item.value)));
  const negative = items.some((item) => item.value < 0);
  const zero = negative ? 50 : 0;
  return (
    <ul className="bars" aria-label={label}>
      {items.map((item) => {
        const size = (Math.abs(item.value) / max) * (negative ? 50 : 100);
        return (
          <li key={item.id} className="bars__row" title={item.detail}>
            <span className="bars__label">{item.label}</span>
            <span className="bars__track" aria-hidden>
              <span className="bars__zero" style={{ left: `${zero}%` }} />
              <span
                className={item.value < 0 ? "bars__fill bars__fill--down" : "bars__fill"}
                style={{ left: `${item.value < 0 ? zero - size : zero}%`, width: `${size}%` }}
              />
            </span>
            <span className="bars__value num">{format(item.value)}</span>
          </li>
        );
      })}
    </ul>
  );
}

interface RangeMeterProps {
  label: string;
  value: number;
  /** Zone saine. */
  healthy: readonly [number, number];
  max: number;
  margin?: number;
}

/** Position d'une valeur par rapport à une zone de référence. */
export function RangeMeter({ label, value, healthy, max, margin = 0 }: RangeMeterProps) {
  const at = (x: number) => `${Math.min(100, Math.max(0, (x / max) * 100))}%`;
  const width = (from: number, to: number) => `${Math.min(100, Math.max(0, ((Math.min(max, to) - Math.max(0, from)) / max) * 100))}%`;
  return (
    <span className="meter" role="img" aria-label={label}>
      <span className="meter__zone" style={{ left: at(healthy[0]), width: width(healthy[0], healthy[1]) }} />
      {margin > 0 && <span className="meter__margin" style={{ left: at(value - margin), width: width(value - margin, value + margin) }} />}
      <span className="meter__mark" style={{ left: at(value) }} />
    </span>
  );
}
