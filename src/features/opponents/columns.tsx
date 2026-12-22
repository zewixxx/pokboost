/** Profil et statistiques clés d'un adversaire : mêmes colonnes dans la liste et dans une main. */
import { statById, type Counters, type StatId } from "../../core/stats/facts";
import { PROFILES, type ProfileId } from "../../core/stats/profiles";
import { cx } from "../../ui/cx";
import { fmt, pct } from "../../ui/format";
import { Badge } from "../../ui/Layout";
import { Term } from "../../ui/Popover";

/** `solid` : nombre de cas en dessous duquel le chiffre est grisé. */
const COLUMNS = {
  vpip: { word: "VPIP", solid: 40 },
  pfr: { word: "PFR", solid: 40 },
  threeBet: { word: "3-bet", solid: 25 },
  af: { word: "AF", solid: 20 },
} as const satisfies Partial<Record<StatId, unknown>>;
export type Column = keyof typeof COLUMNS;

export function ProfileBadge({ id }: { id: ProfileId }) {
  return id === "inconnu" ? <span className="small muted">Trop peu de mains</span> : <Badge>{PROFILES[id].label}</Badge>;
}

export const StatHeads = ({ ids }: { ids: readonly Column[] }) =>
  ids.map((id) => (
    <th key={id} scope="col" className="r">
      <Term word={COLUMNS[id].word}>{COLUMNS[id].word}</Term>
    </th>
  ));

export const StatCells = ({ ids, counters }: { ids: readonly Column[]; counters: Counters }) =>
  ids.map((id) => {
    const { value, sample } = statById(id).read(counters);
    return (
      <td key={id} className={cx("r", sample < COLUMNS[id].solid && "muted")}>
        {sample ? (id === "af" ? fmt(value) : pct(value)) : "—"}
      </td>
    );
  });
