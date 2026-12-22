/** Mains prises en compte par les statistiques : source, format et période, lus dans l'adresse. */
import { useMemo } from "react";
import { setQuery } from "../../app/router";
import type { DecisionSummary } from "../../core/analysis/leaks";
import { FORMAT_LABEL, type GameFormat } from "../../core/hand/types";
import type { HandRow } from "../../core/stats/rows";
import { useLibrary } from "../../data/library";
import { decisionsFor, sourceOf, type Source } from "../../data/scope";
import { SelectField } from "../../ui/Fields";
import { SourcePicker, useSource } from "../hands/SourcePicker";

const PERIODS = [
  { value: "", label: "Depuis le début" },
  { value: "7", label: "7 derniers jours" },
  { value: "30", label: "30 derniers jours" },
  { value: "90", label: "3 derniers mois" },
  { value: "365", label: "12 derniers mois" },
];
const DAY = 86_400_000;

export interface Scope {
  source: Source;
  format: GameFormat | null;
  period: string;
  rows: HandRow[];
  decisions: DecisionSummary[];
  /** Repères à appliquer : les tournois se jouent plus serré en début de partie et plus large avec peu de jetons. */
  game: "cash" | "mtt";
}

export function useScope(query: URLSearchParams): Scope {
  const source = useSource(query);
  const format = query.get("format") as GameFormat | null;
  const period = query.get("periode") ?? "";
  const { rows, decisions } = useLibrary();
  // En deux temps : l'analyse de fond ajoute des décisions sans changer les mains, inutile de refaire les gains.
  const kept = useMemo(() => {
    const since = period ? new Date(Date.now() - Number(period) * DAY).toISOString() : "";
    return rows.filter((row) => sourceOf(row.room) === source && (!format || row.format === format) && row.playedAt >= since);
  }, [rows, source, format, period]);
  return useMemo(() => {
    const cash = kept.filter((row) => row.format === "cash").length;
    return { source, format, period, rows: kept, decisions: decisionsFor(kept, decisions), game: cash * 2 >= kept.length ? "cash" : "mtt" };
  }, [kept, decisions, source, format, period]);
}

/** Les mêmes réglages en haut de chaque onglet : ils suivent d'un onglet à l'autre. */
export function ScopeBar({ scope }: { scope: Scope }) {
  const formats = useLibrary((state) => state.rows);
  const available = useMemo(() => {
    const found = new Set(formats.filter((row) => sourceOf(row.room) === scope.source).map((row) => row.format));
    return (Object.keys(FORMAT_LABEL) as GameFormat[]).filter((format) => found.has(format));
  }, [formats, scope.source]);
  return (
    <div className="filters">
      <SourcePicker value={scope.source} />
      {available.length > 1 && (
        <SelectField
          label="Format"
          value={scope.format ?? ""}
          options={[{ value: "", label: "Tous" }, ...available.map((value) => ({ value, label: FORMAT_LABEL[value] }))]}
          onChange={(value) => setQuery({ format: value })}
        />
      )}
      <SelectField label="Période" value={scope.period} options={PERIODS} onChange={(value) => setQuery({ periode: value })} />
    </div>
  );
}
