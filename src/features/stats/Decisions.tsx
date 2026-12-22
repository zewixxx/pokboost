import { useMemo } from "react";
import { navigate } from "../../app/router";
import { decisionScore, type DecisionSummary } from "../../core/analysis/leaks";
import { isMistake, QUALITY_LABEL, type Quality } from "../../core/analysis/types";
import { POSITION_LABEL, POSITIONS, type Position } from "../../core/hand/positions";
import { STREET_LABEL, STREETS } from "../../core/hand/types";
import { weekKey } from "../../core/stats/aggregate";
import { LineChart } from "../../ui/charts/LineChart";
import { date, fmt, plural, share, signedBb } from "../../ui/format";
import { Alert, Card, Stat } from "../../ui/Layout";
import { QualityMark } from "../../ui/poker/QualityMark";
import type { Scope } from "./scope";

const QUALITIES: Quality[] = ["bon", "correct", "erreur", "grosse-erreur"];
const COLOR: Record<string, string> = { bon: "var(--q-bon)", correct: "var(--q-correct)", erreur: "var(--q-erreur)", "grosse-erreur": "var(--q-grosse)" };

interface Line {
  id: string;
  label: string;
  decisions: DecisionSummary[];
  to?: string;
}

/** Répartition des verdicts, avec le coût : une ligne par rue ou par position. */
function Breakdown({ title, lines, hands }: { title: string; lines: Line[]; hands: number }) {
  return (
    <Card title={title}>
      <div className="table-scroll">
        <table className="table table--dense">
          <thead>
            <tr>
              <th scope="col">{title.replace("Par ", "").replace(/^./, (letter) => letter.toUpperCase())}</th>
              <th scope="col" style={{ width: "33%" }}>Verdicts</th>
              <th scope="col" className="r">Erreurs</th>
              <th scope="col" className="r">Coût pour 100 mains</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const rated = line.decisions.filter((decision) => decision.quality !== "non-evalue");
              const errors = rated.filter((decision) => isMistake(decision.quality)).length;
              const loss = rated.reduce((sum, decision) => sum + decision.evLoss, 0);
              return (
                <tr key={line.id} className={line.to && "clickable"} onClick={line.to ? () => navigate(line.to!) : undefined}>
                  <td className="strong">{line.label}</td>
                  <td>
                    <Split decisions={rated} />
                  </td>
                  <td className="r">
                    {errors} <span className="tiny muted">/ {fmt(rated.length, 0)}</span>
                  </td>
                  <td className="r">{signedBb(hands ? (-loss / hands) * 100 : 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Split({ decisions }: { decisions: readonly DecisionSummary[] }) {
  const total = decisions.length || 1;
  const parts = QUALITIES.map((quality) => ({ quality, part: decisions.filter((decision) => decision.quality === quality).length / total }));
  return (
    <span className="quads" role="img" aria-label={parts.map((item) => `${QUALITY_LABEL[item.quality]} ${share(item.part)}`).join(", ")}>
      {parts.map((item) => item.part > 0 && <span key={item.quality} style={{ flexGrow: item.part, background: COLOR[item.quality] }} title={`${QUALITY_LABEL[item.quality]} : ${share(item.part)}`} />)}
    </span>
  );
}

export function Decisions({ scope }: { scope: Scope }) {
  const { decisions, rows } = scope;
  const rated = useMemo(() => decisions.filter((decision) => decision.quality !== "non-evalue"), [decisions]);
  const score = decisionScore(rated);
  const errors = rated.filter((decision) => isMistake(decision.quality));
  const loss = rated.reduce((sum, decision) => sum + decision.evLoss, 0);
  const solid = rated.filter((decision) => decision.solid).length;

  const weeks = useMemo(() => {
    const groups = new Map<string, DecisionSummary[]>();
    for (const decision of rated) {
      const key = weekKey(decision.playedAt);
      groups.set(key, [...(groups.get(key) ?? []), decision]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([week, list]) => {
        const value = decisionScore(list);
        return value === null ? [] : [{ week, value, count: list.length }];
      });
  }, [rated]);

  if (rated.length === 0)
    return <Alert title="Analyse en cours">Les verdicts apparaîtront ici dès que tes mains auront été analysées. L'avancement est affiché dans le menu.</Alert>;

  const base = `mains?vue=toutes&source=${scope.source}&type=erreurs&tri=erreur`;
  return (
    <>
      <div className="stats">
        <Stat label="Qualité de décision" value={score === null ? "—" : `${fmt(score, 0)} / 100`} note={plural(rated.length, "décision jugée", "décisions jugées")} />
        <Stat label="Erreurs pour 100 mains" value={rows.length ? fmt((errors.length / rows.length) * 100) : "—"} note={plural(errors.length, "erreur")} />
        <Stat label="Coût des erreurs" value={signedBb(rows.length ? (-loss / rows.length) * 100 : 0)} note="Pour 100 mains" />
        <Stat label="Verdicts calculés" value={share(rated.length ? solid / rated.length : 0)} note="Le reste est une estimation" />
      </div>

      <Card title="Répartition des verdicts">
        <Split decisions={rated} />
        <div className="row">
          {QUALITIES.map((quality) => (
            <span key={quality} className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
              <span className="legend__key" style={{ background: COLOR[quality] }} aria-hidden />
              <QualityMark quality={quality} />
              <span className="num small">{share(rated.filter((decision) => decision.quality === quality).length / rated.length)}</span>
            </span>
          ))}
        </div>
      </Card>

      {weeks.length > 1 && (
        <Card title="Qualité de décision par semaine" note="Le meilleur indicateur de progrès : il ne dépend pas des cartes.">
          <LineChart
            label="Qualité de décision par semaine, sur 100"
            series={[{ id: "note", label: "Note sur 100", color: "var(--g1)", values: weeks.map((week) => week.value) }]}
            x={(i) => `Semaine du ${date(weeks[i].week)}, ${plural(weeks[i].count, "décision")}`}
            xTicks={[
              { index: 0, label: date(weeks[0].week) },
              { index: weeks.length - 1, label: date(weeks[weeks.length - 1].week) },
            ]}
            format={(value) => fmt(value, 0)}
            height={220}
          />
        </Card>
      )}

      <div className="split split--even">
        <Breakdown title="Par rue" hands={rows.length} lines={STREETS.map((street) => ({ id: street, label: STREET_LABEL[street], decisions: rated.filter((decision) => decision.street === street) }))} />
        <Breakdown
          title="Par position"
          hands={rows.length}
          lines={POSITIONS.filter((position) => rated.some((decision) => decision.position === position)).map((position: Position) => ({
            id: position,
            label: `${position} · ${POSITION_LABEL[position]}`,
            decisions: rated.filter((decision) => decision.position === position),
            to: `${base}&position=${position}`,
          }))}
        />
      </div>
    </>
  );
}
