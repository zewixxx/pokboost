import { useMemo } from "react";
import { navigate } from "../../app/router";
import { decisionScore } from "../../core/analysis/leaks";
import { FORMAT_LABEL, type GameFormat } from "../../core/hand/types";
import { curve, sessionsOf, summarize, summarizeTournaments } from "../../core/stats/aggregate";
import { winRateInterval } from "../../core/variance/variance";
import { useLibrary } from "../../data/library";
import { LineChart } from "../../ui/charts/LineChart";
import { cx } from "../../ui/cx";
import { date, duration, fmt, gainTone, money, pct, plural, shortDate, signedBb, signedMoney, signedNumber, signedPct } from "../../ui/format";
import { Alert, Card, Stat } from "../../ui/Layout";
import { Term } from "../../ui/Popover";
import type { Scope } from "./scope";

/** Au-delà, la marge d'erreur du taux de gain devient assez petite pour en tirer une conclusion. */
const SOLID_HANDS = 30_000;

export function Overview({ scope }: { scope: Scope }) {
  const { rows } = scope;
  const results = useLibrary((state) => state.results);
  const summary = useMemo(() => summarize(rows), [rows]);
  const points = useMemo(() => curve(rows), [rows]);
  const score = useMemo(() => decisionScore(scope.decisions), [scope.decisions]);
  const sessions = useMemo(() => sessionsOf(rows, results), [rows, results]);
  const [low, high] = winRateInterval(summary.winRate, summary.deviation, summary.hands);
  const minutes = sessions.reduce((sum, session) => sum + Math.max(0, Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60_000, 0);
  const paid = sessions.filter((session) => session.money !== null);
  const currencies = [...new Set(paid.map((session) => session.currency))];
  const total = currencies.length === 1 ? paid.reduce((sum, session) => sum + session.money!, 0) : null;
  const tournaments = summarizeTournaments(sessions.flatMap((session) => (session.result ? [session.result] : [])));
  const formats = useMemo(
    () =>
      (Object.keys(FORMAT_LABEL) as GameFormat[]).flatMap((format) => {
        const subset = rows.filter((row) => row.format === format);
        return subset.length ? [{ format, ...summarize(subset) }] : [];
      }),
    [rows],
  );

  return (
    <>
      <div className="stats">
        <Stat label="Mains jouées" value={fmt(summary.hands, 0)} note={minutes >= 1 ? `${duration(minutes)} de jeu` : undefined} />
        <Stat
          label={<Term word="bb/100">Gain pour 100 mains</Term>}
          value={signedBb(summary.winRate)}
          tone={gainTone(summary.winRate)}
          note={`Vraie valeur : entre ${signedNumber(low, 0)} et ${signedNumber(high, 0)}`}
        />
        <Stat label={<Term word="EV des tapis">Sans la chance des tapis</Term>} value={signedBb(summary.evRate)} note="Gain pour 100 mains, tapis à leur équité" />
        <Stat label="Qualité de décision" value={score === null ? "—" : `${fmt(score, 0)} / 100`} note={score === null ? "Dix décisions analysées au minimum" : "Indépendante des cartes reçues"} />
      </div>

      {summary.hands < SOLID_HANDS && (
        <Alert title="Juge tes décisions, pas encore tes gains">
          {summary.hands < 1_000
            ? `Avec ${plural(summary.hands, "main")}, la chance décide de presque tout.`
            : `Avec ${fmt(summary.hands, 0)} mains, la marge d'erreur reste de ±${fmt((high - low) / 2, 0)} bb pour 100 mains.`}{" "}
          La qualité de décision, elle, est fiable bien plus tôt.
        </Alert>
      )}

      {points.length > 1 && (
        <Card title="Évolution des gains" note="En grosses blindes cumulées. L'écart entre les deux courbes est la part de chance des tapis.">
          <LineChart
            label="Gains cumulés en grosses blindes"
            series={[
              { id: "net", label: "Gain réel", color: "var(--g1)", values: points.map((point) => point.net) },
              { id: "ev", label: "Sans la chance des tapis", color: "var(--g2)", values: points.map((point) => point.ev) },
            ]}
            x={(i) => `${plural(points[i].index, "main")}, ${shortDate(points[i].date)}`}
            xTicks={[
              { index: 0, label: date(points[0].date) },
              { index: points.length - 1, label: date(points[points.length - 1].date) },
            ]}
            format={(value) => signedBb(value, 0)}
          />
        </Card>
      )}

      {(total !== null && paid.length > 0) || tournaments.count > 0 ? (
        <Card title="En argent" note="Cash game et tournois dont le résultat est connu.">
          <div className="stats">
            {total !== null && paid.length > 0 && <Stat label="Résultat" value={signedMoney(total, currencies[0])} tone={gainTone(total)} note={plural(paid.length, "session")} />}
            {total !== null && minutes >= 60 && paid.length === sessions.length && <Stat label="Par heure" value={signedMoney(total / (minutes / 60), currencies[0])} note={`Sur ${duration(minutes)}`} />}
            {tournaments.count > 0 && (
              <>
                <Stat label={<Term word="ROI">ROI en tournoi</Term>} value={signedPct(tournaments.roi * 100, 1)} note={`${plural(tournaments.count, "tournoi")}, ${money(tournaments.buyIns)} engagés`} />
                <Stat label={<Term word="ITM">Places payées</Term>} value={pct(tournaments.itm * 100)} />
              </>
            )}
          </div>
        </Card>
      ) : null}

      {formats.length > 1 && (
        <Card title="Par format" flush>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Format</th>
                  <th scope="col" className="r">Mains</th>
                  <th scope="col" className="r">Pour 100 mains</th>
                  <th scope="col" className="r">Résultat</th>
                </tr>
              </thead>
              <tbody>
                {formats.map((item) => (
                  <tr key={item.format} className="clickable" onClick={() => navigate(`mains?vue=toutes&source=${scope.source}&format=${item.format}`)}>
                    <td className="strong">{FORMAT_LABEL[item.format]}</td>
                    <td className="r">{fmt(item.hands, 0)}</td>
                    <td className="r">{signedBb(item.winRate)}</td>
                    <td className={cx("r strong", item.net > 0 && "pos", item.net < 0 && "neg")}>{signedBb(item.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
