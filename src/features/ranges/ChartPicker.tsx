/** Choix d'un tableau préflop par questions simples : format, situation, positions, profondeur. */
import { useMemo } from "react";
import { CHARTS, type ChartGame, type ChartSituation, type ChartSpec } from "../../core/preflop/charts";
import { POSITION_LABEL } from "../../core/hand/positions";
import { seatLabel, seatName } from "../../core/training/preflop";
import { Segmented, type Option } from "../../ui/Fields";

const GAME: Record<ChartGame, string> = { cash: "Cash game", mtt: "Tournoi", spin: "Expresso" };
const SITUATION: Record<ChartSituation, string> = {
  ouverture: "Personne n'est entré",
  "face-ouverture": "Face à une ouverture",
  "face-3bet": "Face à un 3-bet",
  "face-limp": "Face à un limp",
};

/** Critères d'un tableau, du plus général au plus précis. */
interface Facets {
  game: ChartGame;
  table: "normale" | "duel";
  situation: ChartSituation;
  depth: string;
  hero: string;
  villain: string;
}
const ORDER = ["game", "table", "situation", "depth", "hero", "villain"] as const satisfies readonly (keyof Facets)[];

const depthLabel = ([low, high]: readonly [number, number]) => (high >= 1000 ? `${low} bb et plus` : `${low} à ${high} bb`);

const facetsOf = (chart: ChartSpec): Facets => ({
  game: chart.game,
  table: chart.headsUp ? "duel" : "normale",
  situation: chart.situation,
  depth: depthLabel(chart.depth),
  hero: seatLabel(chart.hero, chart.headsUp),
  villain:
    chart.situation === "face-3bet"
      ? chart.villainInPosition === undefined
        ? ""
        : chart.villainInPosition
          ? "Parle après toi"
          : "Parle avant toi"
      : chart.villain === undefined
        ? ""
        : seatLabel(chart.villain, chart.headsUp),
});

/** Tableau le plus proche quand un critère change : les autres choix sont gardés autant que possible. */
function closest(from: Facets, key: keyof Facets, value: string): ChartSpec {
  const wanted = { ...from, [key]: value } as Facets;
  let best = CHARTS[0];
  let score = -1;
  for (const chart of CHARTS) {
    const facets = facetsOf(chart);
    if (facets[key] !== value) continue;
    const points = ORDER.reduce((sum, facet, i) => sum + (facets[facet] === wanted[facet] ? 2 ** (ORDER.length - i) : 0), 0);
    if (points > score) [best, score] = [chart, points];
  }
  return best;
}

const label = (key: keyof Facets, value: string): string =>
  key === "game" ? GAME[value as ChartGame] : key === "situation" ? SITUATION[value as ChartSituation] : key === "table" ? (value === "duel" ? "À deux" : "Table complète") : value;

const TITLE: Record<keyof Facets, string> = { game: "Format", table: "Joueurs", situation: "Avant toi", depth: "Tapis", hero: "Ta position", villain: "L'adversaire" };

export function ChartPicker({ chart, onChange }: { chart: ChartSpec; onChange: (chart: ChartSpec) => void }) {
  const facets = facetsOf(chart);
  const choices = useMemo(() => {
    let pool: readonly ChartSpec[] = CHARTS;
    return ORDER.map((key) => {
      const values = [...new Set(pool.map((item) => facetsOf(item)[key]))];
      pool = pool.filter((item) => facetsOf(item)[key] === facets[key]);
      return { key, values };
    });
    // Les critères découlent du tableau : lui seul compte.
  }, [chart]);
  return (
    <div className="picker">
      {choices.map(({ key, values }) => {
        if (values.length < 2) return null;
        const options: Option<string>[] = values.map((value) => ({ value, label: label(key, value) }));
        return (
          <div key={key} className="picker__line">
            <span className="picker__title">{key === "villain" && chart.situation === "face-ouverture" ? "Il a ouvert" : TITLE[key]}</span>
            <Segmented label={TITLE[key]} value={facets[key]} options={options} onChange={(value) => onChange(closest(facets, key, value))} />
          </div>
        );
      })}
      <p className="small muted">
        {POSITION_LABEL[seatName(chart.hero, chart.headsUp)]}
        {chart.hero >= 5 && `, entre parenthèses le nombre de joueurs à table`}
        {chart.sizing && `. Taille conseillée : ${chart.sizing}`}.
      </p>
    </div>
  );
}
