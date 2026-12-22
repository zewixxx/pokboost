import { useId, type CSSProperties } from "react";
import { cx } from "../ui/cx";
import { DIAMONDS, diamondPath, FLUX, FLUX_SPAN, HEIGHT, spadePath, type Side } from "./mark";

interface LogoProps {
  size?: number;
  /** Carreaux allumés sur les trois : montre aussi ceux qui restent à allumer. */
  lit?: number;
  /** Les carreaux s'allument l'un après l'autre : quelque chose se prépare. */
  busy?: boolean;
  className?: string;
}

const SIDES: readonly Side[] = ["left", "right"];

/** Emblème de Pokboost. `size` est sa largeur. Les couleurs suivent le thème (`--flux-*`). */
export function Logo({ size = 32, lit, busy, className }: LogoProps) {
  const id = useId();
  const long = busy || lit !== undefined;
  const height = long ? HEIGHT.long : HEIGHT.short;
  return (
    <svg className={cx("logo", busy && "logo--busy", className)} width={size} height={(size * height) / 64} viewBox={`0 0 64 ${height}`} aria-hidden>
      <defs>
        {SIDES.map((side) => (
          <linearGradient key={side} id={`${id}${side}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={FLUX_SPAN.from} y2={FLUX_SPAN.to}>
            {FLUX[side].map(([stop], i) => (
              <stop key={stop} offset={stop} style={{ stopColor: `var(--flux-${side}-${i + 1})` }} />
            ))}
          </linearGradient>
        ))}
      </defs>
      {SIDES.map((side) => (
        <path key={side} d={spadePath(side)} fill={`url(#${id}${side})`} />
      ))}
      {DIAMONDS.slice(0, long ? 3 : 1).map((diamond, i) => (
        <g key={i} className={cx("logo__diamond", lit !== undefined && i >= lit && "logo__diamond--off")} style={{ "--i": i } as CSSProperties}>
          {SIDES.map((side) => (
            <path key={side} d={diamondPath(diamond, side)} fill={`url(#${id}${side})`} />
          ))}
        </g>
      ))}
    </svg>
  );
}
