/** Liste de statistiques avec zone de repère, marge d'erreur et fiabilité : la même pour toi et pour tes adversaires. */
import { marginOfError, reliability, statById, type Counters, type StatId } from "../../core/stats/facts";
import { RangeMeter } from "../../ui/charts/Bars";
import { cx } from "../../ui/cx";
import { fmt, pct } from "../../ui/format";
import { Badge } from "../../ui/Layout";

export const STAT_GROUPS: { title: string; ids: StatId[] }[] = [
  { title: "Avant le flop", ids: ["vpip", "pfr", "limp", "threeBet", "foldTo3Bet", "fourBet", "steal", "foldToSteal", "squeeze"] },
  { title: "Après le flop", ids: ["cbet", "turnCbet", "foldToCbet", "checkRaise", "af", "riverCall"] },
  { title: "À l'abattage", ids: ["wtsd", "wsd", "wwsf"] },
];

export interface StatReading {
  id: StatId;
  label: string;
  help: string;
  value: number;
  sample: number;
  text: string;
  margin: number;
  healthy: [number, number];
  max: number;
  trust: ReturnType<typeof reliability>;
  /** Par rapport à la zone de repère, en tenant compte de la marge d'erreur. */
  verdict: "dans" | "dessus" | "dessous" | "flou" | null;
}

export function readStat(id: StatId, counters: Counters, game: "cash" | "mtt"): StatReading {
  const stat = statById(id);
  const { value, sample } = stat.read(counters);
  const healthy = stat.healthy[game];
  const percent = stat.kind === "percent";
  const margin = percent ? marginOfError(value, sample) : 0;
  const trust = reliability(stat, sample);
  return {
    id,
    label: stat.label,
    help: stat.help,
    value,
    sample,
    text: percent ? pct(value) : fmt(value),
    margin,
    healthy,
    max: percent ? Math.min(100, Math.max(healthy[1] * 1.8, 20)) : healthy[1] * 2,
    trust,
    verdict: trust === "insuffisant" ? null : value + margin < healthy[0] ? "dessous" : value - margin > healthy[1] ? "dessus" : value >= healthy[0] && value <= healthy[1] ? "dans" : "flou",
  };
}

const bounds = (reading: StatReading) => {
  const unit = reading.text.endsWith("%") ? " %" : "";
  return `${fmt(reading.healthy[0], unit ? 0 : 1)} à ${fmt(reading.healthy[1], unit ? 0 : 1)}${unit}`;
};

function Verdict({ reading }: { reading: StatReading }) {
  if (reading.trust === "insuffisant") return <span className="tiny muted">{reading.sample ? `${fmt(reading.sample, 0)} cas : trop peu` : "Aucun cas"}</span>;
  if (reading.verdict === "dans") return <Badge tone="pos">Dans le repère</Badge>;
  // Hors du repère, mais de moins que la marge d'erreur : le hasard suffit à l'expliquer.
  if (reading.verdict === "flou") return <Badge>À confirmer</Badge>;
  return <Badge tone="warn">{reading.verdict === "dessus" ? "Trop haut" : "Trop bas"}</Badge>;
}

interface StatLinesProps {
  counters: Counters;
  game: "cash" | "mtt";
  ids: readonly StatId[];
  selected?: StatId | null;
  onSelect?: (id: StatId) => void;
  /** Deuxième joueur, affiché dans sa propre colonne (« toi »). */
  compare?: Counters;
  /** Pour un adversaire, sortir du repère n'est pas une faute : on n'affiche pas de verdict. */
  judge?: boolean;
}

export function StatLines({ counters, game, ids, selected, onSelect, compare, judge = true }: StatLinesProps) {
  return (
    <ul className="lines">
      {ids.map((id) => {
        const reading = readStat(id, counters, game);
        const other = compare && readStat(id, compare, game);
        const weak = reading.trust === "insuffisant";
        const body = (
          <>
            <span className="lines__label">
              <span className="strong">{reading.label}</span>
              <span className="tiny muted">{reading.help}</span>
            </span>
            <span className={cx("lines__value num", weak && "muted")}>
              {reading.sample ? reading.text : "—"}
              {reading.margin > 0 && reading.sample > 0 && <span className="tiny muted"> ± {fmt(reading.margin, 0)}</span>}
            </span>
            <span className={cx("lines__meter", weak && "lines__meter--weak")}>
              {reading.sample > 0 && (
                <RangeMeter
                  label={`${reading.label} : ${reading.text}, repère ${bounds(reading)}`}
                  value={reading.value}
                  healthy={reading.healthy}
                  max={reading.max}
                  margin={reading.margin}
                />
              )}
              <span className="tiny muted">Repère : {bounds(reading)}</span>
            </span>
            <span className="lines__verdict">
              {judge ? <Verdict reading={reading} /> : other ? <span className="small muted">Toi : {other.sample ? other.text : "—"}</span> : null}
              {!judge && weak && <span className="tiny muted">{reading.sample ? `${fmt(reading.sample, 0)} cas : trop peu` : "Aucun cas"}</span>}
            </span>
          </>
        );
        return (
          <li key={id}>
            {onSelect ? (
              <button type="button" className="lines__row" aria-pressed={selected === id} onClick={() => onSelect(id)}>
                {body}
              </button>
            ) : (
              <div className="lines__row">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
