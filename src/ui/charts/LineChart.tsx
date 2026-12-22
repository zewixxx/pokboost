import { useId, useMemo, useState } from "react";
import { useSize } from "../useSize";
import { compact, niceTicks } from "./scale";

export interface LineSeries {
  id: string;
  label: string;
  color: string;
  values: readonly number[];
  /** Trait fin et discret, sans entrée dans la bulle (parcours simulés). */
  faint?: boolean;
}

export interface LineBand {
  label: string;
  low: readonly number[];
  high: readonly number[];
}

interface LineChartProps {
  label: string;
  series: readonly LineSeries[];
  bands?: readonly LineBand[];
  /** Texte de l'abscisse pour un point. */
  x: (index: number) => string;
  /** Abscisses affichées sous l'axe : début et fin suffisent souvent. */
  xTicks?: readonly { index: number; label: string }[];
  format: (value: number) => string;
  height?: number;
  /** Ligne de repère horizontale, avec son nom. */
  reference?: { value: number; label: string };
  /** Inclure zéro dans l'échelle. */
  zero?: boolean;
}

const MARGIN = { top: 14, right: 14, bottom: 26, left: 50 };

/** Courbes sur un axe unique : repère vertical au survol ou aux flèches du clavier, et tableau des valeurs. */
export function LineChart({ label, series, bands = [], x, xTicks, format, height = 260, reference, zero = true }: LineChartProps) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const [cursor, setCursor] = useState<number | null>(null);
  const tableId = useId();
  const main = series.filter((line) => !line.faint);
  const count = Math.max(0, ...series.map((line) => line.values.length));

  const { ticks, low, high } = useMemo(() => {
    let min = zero ? 0 : Infinity;
    let max = zero ? 0 : -Infinity;
    const include = (values: readonly number[]) => {
      for (const value of values) {
        if (value < min) min = value;
        if (value > max) max = value;
      }
    };
    series.forEach((line) => include(line.values));
    bands.forEach((band) => (include(band.low), include(band.high)));
    if (reference) include([reference.value]);
    if (!Number.isFinite(min)) [min, max] = [0, 1];
    const marks = niceTicks(min, max);
    return { ticks: marks, low: marks[0], high: marks[marks.length - 1] };
  }, [series, bands, reference, zero]);

  const plotWidth = Math.max(1, width - MARGIN.left - MARGIN.right);
  const plotHeight = height - MARGIN.top - MARGIN.bottom;
  const px = (index: number) => MARGIN.left + (count > 1 ? (index / (count - 1)) * plotWidth : plotWidth / 2);
  const py = (value: number) => MARGIN.top + (1 - (value - low) / (high - low || 1)) * plotHeight;
  const line = (values: readonly number[]) => values.map((value, i) => `${i ? "L" : "M"}${px(i).toFixed(1)} ${py(value).toFixed(1)}`).join("");
  const area = (band: LineBand) =>
    `${line(band.high)}${[...band.low].map((value, i) => [value, i] as const).reverse().map(([value, i]) => `L${px(i).toFixed(1)} ${py(value).toFixed(1)}`).join("")}Z`;

  const pick = (clientX: number, box: DOMRect) => {
    const ratio = (clientX - box.left - MARGIN.left) / plotWidth;
    setCursor(Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1)))));
  };
  const onKey = (event: React.KeyboardEvent) => {
    const jump = event.shiftKey ? Math.ceil(count / 20) : 1;
    const step = event.key === "ArrowRight" ? jump : event.key === "ArrowLeft" ? -jump : 0;
    if (!step) return;
    event.preventDefault();
    setCursor((index) => Math.max(0, Math.min(count - 1, (index ?? count - 1) + step)));
  };

  const marks = xTicks ?? (count > 1 ? [{ index: 0, label: x(0) }, { index: count - 1, label: x(count - 1) }] : []);
  const rows = useMemo(() => {
    const size = Math.min(12, count);
    return Array.from({ length: size }, (_, i) => Math.round((i / Math.max(1, size - 1)) * (count - 1)));
  }, [count]);

  return (
    <figure className="chart">
      {main.length > 1 && (
        <ul className="legend">
          {main.map((item) => (
            <li key={item.id}>
              <span className="legend__key legend__key--line" style={{ background: item.color }} aria-hidden />
              {item.label}
            </li>
          ))}
          {bands.map((band) => (
            <li key={band.label}>
              <span className="legend__key" style={{ background: "var(--g1)", opacity: 0.25 }} aria-hidden />
              {band.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={ref} className="chart__plot" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${label}. ${main.map((item) => `${item.label} : ${format(item.values[item.values.length - 1] ?? 0)}`).join(", ")}. Flèches pour parcourir.`}
            aria-describedby={tableId}
            tabIndex={0}
            onPointerMove={(event) => pick(event.clientX, event.currentTarget.getBoundingClientRect())}
            onPointerDown={(event) => pick(event.clientX, event.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setCursor(null)}
            onKeyDown={onKey}
            onBlur={() => setCursor(null)}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={py(tick)} y2={py(tick)} stroke={tick === 0 ? "var(--line-strong)" : "var(--line)"} />
                <text x={MARGIN.left - 8} y={py(tick)} dy="0.32em" textAnchor="end" className="chart__tick">
                  {compact(tick)}
                </text>
              </g>
            ))}
            {marks.map(({ index, label: text }, i) => (
              <text key={index} x={px(index)} y={height - 6} textAnchor={i === 0 && index === 0 ? "start" : index === count - 1 ? "end" : "middle"} className="chart__tick">
                {text}
              </text>
            ))}
            {bands.map((band, i) => (
              <path key={band.label} d={area(band)} fill="var(--g1)" opacity={0.1 + i * 0.08} />
            ))}
            {main.length === 1 && bands.length === 0 && main[0].values.length > 1 && (
              <path d={`${line(main[0].values)}L${px(main[0].values.length - 1).toFixed(1)} ${py(Math.max(low, Math.min(high, 0))).toFixed(1)}L${px(0).toFixed(1)} ${py(Math.max(low, Math.min(high, 0))).toFixed(1)}Z`} fill={main[0].color} opacity={0.1} />
            )}
            {series.map((item) => (
              <path key={item.id} d={line(item.values)} fill="none" stroke={item.color} strokeWidth={item.faint ? 1 : 2} opacity={item.faint ? 0.35 : 1} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {reference && (
              <g>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={py(reference.value)} y2={py(reference.value)} stroke="var(--text-2)" strokeWidth={1.5} strokeDasharray="6 4" />
                <text x={width - MARGIN.right} y={py(reference.value) - 6} textAnchor="end" className="chart__note">
                  {reference.label}
                </text>
              </g>
            )}
            {cursor !== null && (
              <g>
                <line x1={px(cursor)} x2={px(cursor)} y1={MARGIN.top} y2={height - MARGIN.bottom} stroke="var(--text-3)" />
                {main.map((item) => item.values[cursor] !== undefined && <circle key={item.id} cx={px(cursor)} cy={py(item.values[cursor])} r={4.5} fill={item.color} stroke="var(--surface)" strokeWidth={2} />)}
              </g>
            )}
          </svg>
        )}
        {cursor !== null && (
          <div className="chart__tip" role="status" style={px(cursor) > width / 2 ? { right: width - px(cursor) + 12 } : { left: px(cursor) + 12 }}>
            <span className="muted tiny">{x(cursor)}</span>
            {main.map((item) => (
              <span key={item.id} className="chart__row">
                <span className="legend__key legend__key--line" style={{ background: item.color }} aria-hidden />
                <strong className="num">{format(item.values[cursor] ?? 0)}</strong>
                <span className="muted">{item.label}</span>
              </span>
            ))}
            {bands.map((band) => (
              <span key={band.label} className="chart__row muted num">
                {band.label} : {format(band.low[cursor])} à {format(band.high[cursor])}
              </span>
            ))}
          </div>
        )}
      </div>
      <details className="details" id={tableId}>
        <summary>Voir les chiffres</summary>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Point</th>
                {main.map((item) => (
                  <th key={item.id} scope="col" className="r">
                    {item.label}
                  </th>
                ))}
                {bands.map((band) => (
                  <th key={band.label} scope="col" className="r">
                    {band.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((index) => (
                <tr key={index}>
                  <td>{x(index)}</td>
                  {main.map((item) => (
                    <td key={item.id} className="r">
                      {format(item.values[index] ?? 0)}
                    </td>
                  ))}
                  {bands.map((band) => (
                    <td key={band.label} className="r">
                      {format(band.low[index])} à {format(band.high[index])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
