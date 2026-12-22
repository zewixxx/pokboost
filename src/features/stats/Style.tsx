import { useMemo, useState } from "react";
import { reliability, statById, STATS, type StatId } from "../../core/stats/facts";
import { sumCounters } from "../../core/stats/rows";
import { profileOf } from "../../core/stats/profiles";
import { LineChart } from "../../ui/charts/LineChart";
import { fmt, pct, plural, shortDate } from "../../ui/format";
import { Alert, Card } from "../../ui/Layout";
import { SelectField } from "../../ui/Fields";
import type { Scope } from "./scope";
import { readStat, STAT_GROUPS, StatLines } from "./StatLines";

/** Découpe les mains en tranches égales, de la plus ancienne à la plus récente. */
function slices<T>(list: readonly T[], size: number, most: number): T[][] {
  const count = Math.min(most, Math.floor(list.length / size));
  if (count < 2) return [];
  return Array.from({ length: count }, (_, i) => list.slice(Math.floor((i * list.length) / count), Math.floor(((i + 1) * list.length) / count)));
}

export function Style({ scope }: { scope: Scope }) {
  const { rows, game } = scope;
  const counters = useMemo(() => sumCounters(rows.map((row) => row.counters)), [rows]);
  const profile = profileOf(counters);
  const [selected, setSelected] = useState<StatId>("vpip");
  const readings = STATS.map((stat) => readStat(stat.id, counters, game));
  const off = readings.filter((reading) => reading.verdict === "dessus" || reading.verdict === "dessous");
  const known = readings.filter((reading) => reading.trust !== "insuffisant").length;

  const periods = useMemo(() => {
    const sorted = [...rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
    return slices(sorted, 60, 12).map((part) => ({ date: part[part.length - 1].playedAt, hands: part.length, counters: sumCounters(part.map((row) => row.counters)) }));
  }, [rows]);
  const stat = statById(selected);
  const values = periods.map((period) => stat.read(period.counters).value);
  const healthy = stat.healthy[game];
  const format = (value: number) => (stat.kind === "percent" ? pct(value) : fmt(value));

  return (
    <>
      <Card title={profile.id === "inconnu" ? "Style de jeu : encore inconnu" : `Ton style : ${profile.label.toLowerCase()}`}>
        <p className="soft">{profile.description}</p>
        <p className="small muted">
          {known === 0
            ? "Aucune statistique n'a encore assez d'occasions pour être jugée."
            : off.length === 0
              ? `Sur ${plural(known, "statistique fiable", "statistiques fiables")}, aucune ne sort nettement du repère.`
              : `À regarder en premier : ${off
                  .slice(0, 4)
                  .map((reading) => `${reading.label} (${reading.text})`)
                  .join(", ")}.`}{" "}
          Repères : {game === "cash" ? "cash game à 6 joueurs" : "tournois"}, joueurs gagnants.
        </p>
      </Card>

      {rows.length < 300 && (
        <Alert title="Échantillon encore jeune">Chaque statistique compte ses occasions, pas tes mains. Celles qui en manquent restent en gris : ne change rien à ton jeu à cause d'elles.</Alert>
      )}

      {STAT_GROUPS.map((group) => (
        <Card key={group.title} title={group.title} flush>
          <StatLines counters={counters} game={game} ids={group.ids} selected={selected} onSelect={setSelected} />
        </Card>
      ))}

      <Card
        title="Évolution d'une statistique"
        note={`Repère : de ${format(healthy[0])} à ${format(healthy[1])}.`}
        action={<SelectField label="Statistique" value={selected} options={STATS.map((item) => ({ value: item.id, label: item.label }))} onChange={setSelected} />}
      >
        {periods.length < 2 ? (
          <p className="muted">Il faut au moins 120 mains pour dessiner une évolution.</p>
        ) : (
          <LineChart
            label={`Évolution : ${stat.label}`}
            series={[{ id: stat.id, label: stat.label, color: "var(--g1)", values }]}
            bands={[{ label: "Repère", low: periods.map(() => healthy[0]), high: periods.map(() => healthy[1]) }]}
            x={(i) => `${plural(periods[i].hands, "main")} jusqu'au ${shortDate(periods[i].date)}${reliability(stat, stat.read(periods[i].counters).sample) === "insuffisant" ? " (peu fiable)" : ""}`}
            xTicks={[
              { index: 0, label: "Début" },
              { index: periods.length - 1, label: "Maintenant" },
            ]}
            format={format}
            height={220}
          />
        )}
      </Card>
    </>
  );
}
