import { useMemo } from "react";
import { strategyOf, type ChartSpec } from "../../core/preflop/charts";
import { ACTION_COLOR, RangeGrid, RangeLegend, type RangeLayer } from "./RangeGrid";

const LABELS = { allin: "Tapis", raise: "Relancer", call: "Suivre", limp: "Limper" } as const;

/** Couches colorées d'un tableau préflop, dans l'ordre de lecture habituel. */
export function chartLayers(chart: ChartSpec): RangeLayer[] {
  const strategy = strategyOf(chart);
  const order = ["allin", "raise", "call", "limp"] as const;
  return order.flatMap((id) => {
    const weights = strategy[id];
    return weights ? [{ id, label: id === "raise" && chart.situation === "face-ouverture" ? "Sur-relancer" : id === "raise" && chart.situation === "face-3bet" ? "4-bet" : LABELS[id], color: ACTION_COLOR[id], weights }] : [];
  });
}

interface ChartGridProps {
  chart: ChartSpec;
  label: string;
  marked?: number;
  selected?: number | null;
  onSelect?: (handClass: number) => void;
  legend?: boolean;
}

export function ChartGrid({ chart, label, marked, selected, onSelect, legend = true }: ChartGridProps) {
  const layers = useMemo(() => chartLayers(chart), [chart]);
  return (
    <div className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
      <RangeGrid label={label} layers={layers} marked={marked} selected={selected} onSelect={onSelect} />
      {legend && <RangeLegend layers={layers} rest={chart.situation === "face-limp" ? "Checker" : "Passer"} />}
    </div>
  );
}
