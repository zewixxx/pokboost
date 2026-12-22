/** Quelles mains compter : les vraies, celles de la table d'entraînement, ou la session d'exemple. Jamais mélangées. */
import { useMemo } from "react";
import type { DecisionSummary } from "../core/analysis/leaks";
import type { DecisionRecord } from "../core/analysis/record";
import type { RoomId } from "../core/hand/types";
import type { HandRow } from "../core/stats/rows";
import { mistakesIn, type Mistake } from "../core/training/mistakes";
import { useLibrary, type LibraryState } from "./library";
import { useTraining } from "./personal";

export type Source = "reelles" | "entrainement" | "exemple";

/** Dans l'ordre d'intérêt : les vraies mains d'abord. */
export const SOURCES: readonly Source[] = ["reelles", "exemple", "entrainement"];

export const SOURCE_LABEL: Record<Source, string> = {
  reelles: "Mes vraies parties",
  entrainement: "Table d'entraînement",
  exemple: "Session d'exemple",
};

export const sourceOf = (room: RoomId): Source => (room === "entrainement" ? "entrainement" : room === "exemple" ? "exemple" : "reelles");

export interface SourceCounts {
  counts: Record<Source, number>;
  /** Source à montrer par défaut. */
  preferred: Source;
}

export function countSources(rows: readonly HandRow[], among: readonly Source[] = SOURCES): SourceCounts {
  const counts: Record<Source, number> = { reelles: 0, entrainement: 0, exemple: 0 };
  for (const row of rows) counts[sourceOf(row.room)]++;
  return { counts, preferred: among.find((source) => counts[source] > 0) ?? "reelles" };
}

export function useSources(among: readonly Source[] = SOURCES): SourceCounts {
  const rows = useLibrary((state) => state.rows);
  return useMemo(() => countSources(rows, among), [rows, among]);
}

/** Mains de la source montrée par défaut : les vraies, sinon la session d'exemple. */
export function usePreferredRows(): HandRow[] {
  const rows = useLibrary((state) => state.rows);
  const { preferred } = useSources();
  return useMemo(() => rows.filter((row) => sourceOf(row.room) === preferred), [rows, preferred]);
}

/** Verdicts de ces mains. */
export function usePreferredRecords(): DecisionRecord[] {
  const rows = usePreferredRows();
  const decisions = useLibrary((state) => state.decisions);
  return useMemo(() => rows.flatMap((row) => decisions.get(row.id) ?? []), [rows, decisions]);
}

/** Erreurs à rejouer dans ces mains, avec leur place dans la répétition espacée. */
export function useMistakes(leakId: string | null = null): Mistake[] {
  const records = usePreferredRecords();
  const memory = useTraining();
  return useMemo(() => mistakesIn(records, memory, leakId), [records, memory, leakId]);
}

/** Décisions de ces mains, dans l'ordre des lignes. */
export function decisionsFor(rows: readonly HandRow[], decisions: LibraryState["decisions"]): DecisionSummary[] {
  return rows.flatMap((row) => decisions.get(row.id)?.decisions ?? []);
}
