/** Filtres de la liste de mains. Ils vivent dans l'adresse : un lien ou « précédent » les retrouve. */
import { leakIdOf } from "../../core/analysis/leaks";
import { isMistake } from "../../core/analysis/types";
import type { Position } from "../../core/hand/positions";
import type { GameFormat } from "../../core/hand/types";
import type { ProfileId } from "../../core/stats/profiles";
import type { HandRow } from "../../core/stats/rows";
import { playerKey, type LibraryState } from "../../data/library";
import { sourceOf, type Source } from "../../data/scope";

export type Flag = "tapis" | "gros" | "abattage" | "gagnees" | "perdues" | "marquees" | "erreurs";
export const FLAG_LABEL: Record<Flag, string> = {
  erreurs: "Avec erreur",
  marquees: "Marquées",
  tapis: "Tapis",
  gros: "Gros pots",
  abattage: "Abattage",
  gagnees: "Gagnées",
  perdues: "Perdues",
};
/** Un pot est « gros » à partir de 30 bb : environ un pot sur quinze en cash game. */
const BIG_POT = 30;

export type Sort = "recent" | "erreur" | "perte" | "gain" | "pot";
export const SORT_LABEL: Record<Sort, string> = {
  recent: "Date",
  erreur: "Coût des erreurs",
  perte: "Pertes",
  gain: "Gains",
  pot: "Taille du pot",
};

export interface Filters {
  source: Source;
  session: string | null;
  format: GameFormat | null;
  position: Position | null;
  handClass: number | null;
  /** Clé d'un adversaire : seuls les coups disputés contre lui. */
  player: string | null;
  /** Type d'adversaire : seuls les coups disputés contre au moins un joueur de ce profil. */
  profile: ProfileId | null;
  /** Identifiant d'une fuite : seules les mains où elle apparaît. */
  leak: string | null;
  flags: ReadonlySet<Flag>;
  sort: Sort;
}

export function readFilters(query: URLSearchParams, preferred: Source): Filters {
  const flags = (query.get("type") ?? "").split(",").filter((flag): flag is Flag => flag in FLAG_LABEL);
  const sort = query.get("tri");
  const handClass = query.get("main");
  return {
    source: (query.get("source") as Source | null) ?? preferred,
    session: query.get("session"),
    format: query.get("format") as GameFormat | null,
    position: query.get("position") as Position | null,
    handClass: handClass === null || Number.isNaN(Number(handClass)) ? null : Number(handClass),
    player: query.get("joueur"),
    profile: query.get("contre") as ProfileId | null,
    leak: query.get("fuite"),
    flags: new Set(flags),
    sort: sort && sort in SORT_LABEL ? (sort as Sort) : "recent",
  };
}

const MATCH: Record<Flag, (row: HandRow, state: Pick<LibraryState, "marks" | "decisions">) => boolean> = {
  tapis: (row) => row.allIn,
  gros: (row) => row.pot >= BIG_POT,
  abattage: (row) => row.showdown,
  gagnees: (row) => row.net > 0.005,
  perdues: (row) => row.net < -0.005,
  marquees: (row, { marks }) => marks.has(row.id),
  erreurs: (row, { decisions }) => {
    const record = decisions.get(row.id);
    return record !== undefined && isMistake(record.worst);
  },
};

/** `profiles` : profil de chaque adversaire connu, par clé de joueur. */
export function applyFilters(
  rows: readonly HandRow[],
  filters: Filters,
  profiles: ReadonlyMap<string, ProfileId>,
  state: Pick<LibraryState, "marks" | "decisions">,
): HandRow[] {
  const flags = [...filters.flags];
  const against = (row: HandRow, test: (key: string) => boolean) => row.rivals.some((name) => test(playerKey(row.room, name)));
  const kept = rows.filter(
    (row) =>
      // Une session ou un adversaire précis l'emporte sur la source : le lien doit toujours ouvrir quelque chose.
      (filters.session ? row.sessionId === filters.session : filters.player ? against(row, (key) => key === filters.player) : sourceOf(row.room) === filters.source) &&
      (!filters.profile || against(row, (key) => profiles.get(key) === filters.profile)) &&
      (!filters.format || row.format === filters.format) &&
      (!filters.position || row.position === filters.position) &&
      (filters.handClass === null || row.handClass === filters.handClass) &&
      (!filters.leak || state.decisions.get(row.id)?.decisions.some((decision) => leakIdOf(decision) === filters.leak)) &&
      flags.every((flag) => MATCH[flag](row, state)),
  );
  const loss = (row: HandRow) => state.decisions.get(row.id)?.evLoss ?? 0;
  switch (filters.sort) {
    case "erreur":
      return kept.sort((a, b) => loss(b) - loss(a));
    case "perte":
      return kept.sort((a, b) => a.net - b.net);
    case "gain":
      return kept.sort((a, b) => b.net - a.net);
    case "pot":
      return kept.sort((a, b) => b.pot - a.pot);
    default:
      return kept;
  }
}

/** Liste d'où l'on vient : « main suivante » suit l'ordre affiché. */
let current: readonly string[] = [];
export const setHandList = (ids: readonly string[]): void => void (current = ids);
export const handList = (): readonly string[] => current;
