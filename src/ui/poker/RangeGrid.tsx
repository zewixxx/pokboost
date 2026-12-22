import { memo, useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import { CLASS_COMBOS, CLASS_COUNT, CLASS_NAME } from "../../core/combos";
import { fmt, share } from "../format";
import { cx } from "../cx";

export type ActionColor = "allin" | "raise" | "call" | "limp" | "check" | "fold";

/** Couleur d'une action, partout la même : grille, barres, légendes. */
export const ACTION_COLOR: Record<ActionColor, string> = {
  allin: "var(--a-allin)",
  raise: "var(--a-raise)",
  call: "var(--a-call)",
  limp: "var(--a-limp)",
  check: "var(--a-limp)",
  fold: "var(--a-fold)",
};

export interface RangeLayer {
  id: string;
  label: string;
  color: string;
  /** Fréquence de 0 à 1 pour chacune des 169 mains. */
  weights: ArrayLike<number>;
}

interface RangeGridProps {
  label: string;
  layers: readonly RangeLayer[];
  /** Poids de présence dans la range : la case est d'autant moins remplie que la main est rare. */
  presence?: ArrayLike<number>;
  /** Main à entourer (celle du héros, celle de la question). */
  marked?: number;
  selected?: number | null;
  onSelect?: (handClass: number) => void;
  /** Active la peinture au glisser : reçoit les cases touchées et le sens (ajouter ou retirer). */
  onPaint?: (handClass: number, add: boolean) => void;
  /** Texte d'une case, en plus de son nom (EV, équité…). */
  note?: (handClass: number) => string;
  /** Petit chiffre affiché dans la case. */
  figure?: (handClass: number) => string | null;
}

const round = (value: number) => Math.round(value * 1000) / 10;

/** Dégradé à bandes nettes : une bande par action, dans l'ordre des couches. `reach` : largeur remplie, en pourcentage. */
function background(layers: readonly RangeLayer[], id: number, presence: number): { fill: string; reach: number } {
  if (presence <= 0.004) return { fill: "none", reach: 0 };
  let at = 0;
  const stops: string[] = [];
  for (const layer of layers) {
    const weight = layer.weights[id];
    if (!(weight > 0.004)) continue;
    const end = Math.min(100, at + round(weight));
    stops.push(`${layer.color} ${at}% ${end}%`);
    at = end;
  }
  if (stops.length === 0) return { fill: "none", reach: 0 };
  if (at < 99.5) stops.push(`transparent ${at}%`);
  return { fill: `linear-gradient(90deg, ${stops.join(", ")})`, reach: at };
}

interface CellProps {
  id: number;
  fill: string;
  reach: number;
  presence: number;
  marked: boolean;
  selected: boolean;
  active: boolean;
  interactive: boolean;
  title: string;
  figure: string | null;
}

const Cell = memo(function Cell({ id, fill, reach, presence, marked, selected, active, interactive, title, figure }: CellProps) {
  const on = fill !== "none";
  const className = cx(
    "rg__cell",
    on && "rg__cell--on",
    on && (reach < 99.5 || presence < 0.995) && "rg__cell--part",
    presence <= 0.004 && "rg__cell--out",
    marked && "rg__cell--marked",
    selected && "rg__cell--selected",
  );
  const style = { "--fill": fill, "--reach": `${reach}%`, "--presence": `${Math.round(Math.max(presence, 0.12) * 100)}%` } as CSSProperties;
  const body = (
    <span className="rg__ink">
      <span>{CLASS_NAME[id]}</span>
      {figure && <span className="rg__figure">{figure}</span>}
    </span>
  );
  return interactive ? (
    <button type="button" className={className} style={style} data-hand={id} tabIndex={active ? 0 : -1} aria-label={title} title={title} aria-pressed={selected}>
      {body}
    </button>
  ) : (
    <span className={className} style={style} data-hand={id} title={title} role="img" aria-label={title}>
      {body}
    </span>
  );
});

/** Grille des 169 mains de départ. Au clavier : une seule tabulation, puis les flèches. */
export function RangeGrid({ label, layers, presence, marked, selected = null, onSelect, onPaint, note, figure }: RangeGridProps) {
  const root = useRef<HTMLDivElement>(null);
  const stroke = useRef<{ add: boolean; last: number } | null>(null);
  const [focus, setFocus] = useState(0);
  const interactive = Boolean(onSelect || onPaint);

  const cells = useMemo(
    () =>
      Array.from({ length: CLASS_COUNT }, (_, id) => {
        const there = presence ? Math.min(1, presence[id]) : 1;
        const parts = layers.flatMap((layer) => (layer.weights[id] > 0.004 ? [`${layer.label} ${share(layer.weights[id])}`] : []));
        const extra = note?.(id);
        return {
          id,
          there,
          ...background(layers, id, there),
          title: `${CLASS_NAME[id]} : ${there <= 0.004 ? "hors de la range" : parts.length ? parts.join(", ") : "jamais"}${extra ? `. ${extra}` : ""}`,
          figure: there > 0.004 ? (figure?.(id) ?? null) : null,
        };
      }),
    [layers, presence, note, figure],
  );

  const handAt = (x: number, y: number) => {
    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-hand]");
    return cell && root.current?.contains(cell) ? Number(cell.dataset.hand) : -1;
  };
  const painted = useCallback((id: number) => layers.some((layer) => layer.weights[id] > 0.5), [layers]);

  const start = (event: React.PointerEvent) => {
    const id = handAt(event.clientX, event.clientY);
    if (id < 0) return;
    setFocus(id);
    onSelect?.(id);
    if (!onPaint) return;
    event.preventDefault();
    root.current?.setPointerCapture?.(event.pointerId);
    stroke.current = { add: !painted(id), last: id };
    onPaint(id, stroke.current.add);
  };
  const move = (event: React.PointerEvent) => {
    if (!stroke.current || !onPaint) return;
    const id = handAt(event.clientX, event.clientY);
    if (id < 0 || id === stroke.current.last) return;
    stroke.current.last = id;
    onPaint(id, stroke.current.add);
  };
  const stop = () => {
    stroke.current = null;
  };

  const onKey = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 13, ArrowUp: -13 }[event.key];
    if (step !== undefined) {
      const next = focus + step;
      if (next < 0 || next >= CLASS_COUNT) return;
      event.preventDefault();
      setFocus(next);
      root.current?.querySelector<HTMLElement>(`[data-hand="${next}"]`)?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect?.(focus);
      onPaint?.(focus, !painted(focus));
    }
  };

  return (
    <div
      ref={root}
      className={cx("rg", onPaint && "rg--paint")}
      role={interactive ? "grid" : "img"}
      aria-label={label}
      onPointerDown={interactive ? start : undefined}
      onPointerMove={onPaint ? move : undefined}
      onPointerUp={stop}
      onPointerCancel={stop}
      onKeyDown={interactive ? onKey : undefined}
    >
      {cells.map((cell) => (
        <Cell
          key={cell.id}
          id={cell.id}
          fill={cell.fill}
          reach={cell.reach}
          presence={cell.there}
          marked={marked === cell.id}
          selected={selected === cell.id}
          active={focus === cell.id}
          interactive={interactive}
          title={cell.title}
          figure={cell.figure}
        />
      ))}
    </div>
  );
}

interface LegendProps {
  layers: readonly RangeLayer[];
  presence?: ArrayLike<number>;
  /** Nom donné au reste des mains (« Passer », « Check »…). */
  rest?: string;
}

/** Part de chaque action sur l'ensemble de la range, avec barre et chiffres. */
export function RangeLegend({ layers, presence, rest = "Passer" }: LegendProps) {
  const parts = useMemo(() => {
    let total = 0;
    const sums = layers.map(() => 0);
    for (let id = 0; id < CLASS_COUNT; id++) {
      const weight = CLASS_COMBOS[id] * (presence ? presence[id] : 1);
      total += weight;
      layers.forEach((layer, i) => (sums[i] += weight * layer.weights[id]));
    }
    const used = sums.reduce((sum, value) => sum + value, 0);
    return {
      items: [
        ...layers.map((layer, i) => ({ id: layer.id, label: layer.label, color: layer.color, part: total ? sums[i] / total : 0, combos: sums[i] })),
        { id: "reste", label: rest, color: "var(--a-fold)", part: total ? Math.max(0, 1 - used / total) : 0, combos: total - used },
      ],
    };
  }, [layers, presence, rest]);
  return <ShareBar items={parts.items} />;
}

export interface ShareItem {
  id: string;
  label: string;
  color: string;
  part: number;
  combos?: number;
}

/** Barre segmentée et légende chiffrée : répartition d'un tout. */
export function ShareBar({ items }: { items: readonly ShareItem[] }) {
  const shown = items.filter((item) => item.part > 0.0005);
  return (
    <div className="stack" style={{ "--gap": "var(--s2)" } as CSSProperties}>
      <div className="sharebar" role="img" aria-label={shown.map((item) => `${item.label} ${share(item.part, 1)}`).join(", ")}>
        {shown.map((item) => (
          <span key={item.id} style={{ flexGrow: item.part, background: item.color }} title={`${item.label} : ${share(item.part, 1)}`} />
        ))}
      </div>
      <ul className="legend">
        {shown.map((item) => (
          <li key={item.id}>
            <span className="legend__key" style={{ background: item.color }} aria-hidden />
            {item.label}
            <strong className="num">{share(item.part, item.part < 0.1 ? 1 : 0)}</strong>
            {item.combos !== undefined && <span className="muted tiny num">{fmt(item.combos, 0)} combos</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
