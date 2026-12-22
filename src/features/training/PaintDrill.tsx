import { useMemo, useState } from "react";
import { Eraser } from "lucide-react";
import { CLASS_COMBOS, CLASS_COUNT } from "../../core/combos";
import { strategyOf, type ChartGame, type ChartSpec } from "../../core/preflop/charts";
import { chartsFor, describeChart } from "../../core/training/preflop";
import { rangeAccuracy } from "../../core/training/river";
import { pick } from "../../core/rng";
import { answered } from "../../data/personal";
import { useSettings } from "../../data/settings";
import { Button } from "../../ui/Button";
import { Segmented } from "../../ui/Fields";
import { pct, share } from "../../ui/format";
import { ChartGrid } from "../../ui/poker/ChartGrid";
import { ACTION_COLOR, RangeGrid, RangeLegend, type RangeLayer } from "../../ui/poker/RangeGrid";
import { DrillFrame, VerdictBanner } from "./DrillFrame";
import { drillById } from "./drills";
import { useRng, useRound } from "./useRound";

const drill = drillById("repeindre")!;

type Brush = "raise" | "call" | "limp" | "allin";
const BRUSHES: readonly Brush[] = ["allin", "raise", "call", "limp"];
const LABEL: Record<Brush, string> = { allin: "Tapis", raise: "Relancer", call: "Suivre", limp: "Limper" };
type Painting = Record<Brush, Float32Array>;

const blank = (): Painting => ({ raise: new Float32Array(CLASS_COUNT), call: new Float32Array(CLASS_COUNT), limp: new Float32Array(CLASS_COUNT), allin: new Float32Array(CLASS_COUNT) });
const brushesOf = (chart: ChartSpec) => BRUSHES.filter((brush) => chart[brush]);

/** Note d'une grille : chaque action compte selon le nombre de mains qu'elle concerne. */
function accuracy(chart: ChartSpec, painting: Painting): number {
  const reference = strategyOf(chart);
  let score = 0;
  let total = 0;
  for (const brush of brushesOf(chart)) {
    const range = reference[brush]!;
    let size = 0;
    for (let id = 0; id < CLASS_COUNT; id++) size += range[id] * CLASS_COMBOS[id];
    score += rangeAccuracy(painting[brush], range, CLASS_COMBOS) * size;
    total += size;
  }
  return total ? score / total : 1;
}

export function PaintDrill({ only }: { only?: ChartSpec }) {
  const settings = useSettings();
  const rng = useRng();
  const [game, setGame] = useState<ChartGame>(settings.game);
  const make = (nextGame: ChartGame, previous?: ChartSpec): ChartSpec => {
    if (only) return only;
    const charts = chartsFor({ games: [nextGame], situations: ["ouverture", "face-ouverture", "face-3bet"] });
    return pick(rng, charts.length > 1 ? charts.filter((item) => item !== previous) : charts);
  };
  const [chart, setChart] = useState(() => make(game));
  const [painting, setPainting] = useState(blank);
  const [brush, setBrush] = useState<Brush>(() => brushesOf(chart)[0]);
  const [view, setView] = useState<"ecarts" | "reference">("ecarts");
  const draw = (nextGame = game) => {
    const next = make(nextGame, chart);
    setChart(next);
    setPainting(blank());
    setBrush(brushesOf(next)[0]);
    setView("ecarts");
  };
  const round = useRound(() => draw(), 3);

  const brushes = brushesOf(chart);
  const layers = useMemo<RangeLayer[]>(() => brushes.map((id) => ({ id, label: LABEL[id], color: ACTION_COLOR[id], weights: painting[id] })), [brushes.join(), painting]);
  const score = round.answered ? accuracy(chart, painting) : 0;

  /** Trois couches de correction : bien placé, oublié, en trop. */
  const differences = useMemo<RangeLayer[]>(() => {
    const reference = strategyOf(chart);
    const right = new Float32Array(CLASS_COUNT);
    const missed = new Float32Array(CLASS_COUNT);
    const extra = new Float32Array(CLASS_COUNT);
    for (let id = 0; id < CLASS_COUNT; id++) {
      let wanted = 0;
      let given = 0;
      let common = 0;
      for (const action of BRUSHES) {
        const target = reference[action]?.[id] ?? 0;
        wanted += target;
        given += painting[action][id];
        common += Math.min(target, painting[action][id]);
      }
      right[id] = common;
      missed[id] = Math.max(0, wanted - common);
      extra[id] = Math.min(1 - Math.min(1, common + missed[id]), Math.max(0, given - common));
    }
    return [
      { id: "juste", label: "Bien placé", color: "var(--g1)", weights: right },
      { id: "oublie", label: "Oublié", color: "var(--up)", weights: missed },
      { id: "trop", label: "En trop", color: "var(--down)", weights: extra },
    ];
  }, [chart, painting]);

  const paint = (id: number, add: boolean) => {
    if (round.answered) return;
    setPainting((previous) => {
      const next = { ...previous };
      for (const action of BRUSHES) {
        if (action !== brush && !(add && previous[action][id])) continue;
        next[action] = previous[action].slice();
        next[action][id] = action === brush && add ? 1 : 0;
      }
      return next;
    });
  };
  const correct = () => {
    const result = accuracy(chart, painting);
    answered({ topic: "repeindre", good: result >= 0.8 });
    round.record({ verdict: result >= 0.9 ? "juste" : result >= 0.8 ? "accepte" : "faux", recap: `${describeChart(chart)} : ${share(result)} des mains bien placées.` });
  };

  return (
    <DrillFrame
      drill={drill}
      round={round}
      settings={
        !only && <Segmented
          label="Format"
          value={game}
          options={[{ value: "cash", label: "Cash game" }, { value: "mtt", label: "Tournoi" }, { value: "spin", label: "Expresso" }]}
          onChange={(value) => {
            setGame(value);
            if (!round.answered) draw(value);
          }}
        />
      }
      feedback={
        round.answered && (
          <>
            <VerdictBanner verdict={score >= 0.9 ? "juste" : score >= 0.8 ? "accepte" : "faux"} title={`${pct(score * 100)} de mains bien placées`}>
              {score >= 0.9 ? "Tu connais ce tableau." : "Regarde surtout les zones oubliées : ce sont elles qui coûtent le plus."}
            </VerdictBanner>
            <Segmented label="Affichage" value={view} options={[{ value: "ecarts", label: "Mes écarts" }, { value: "reference", label: "La référence" }]} onChange={setView} />
            {view === "ecarts" ? (
              <>
                <RangeGrid label="Écarts avec la référence" layers={differences} />
                <RangeLegend layers={differences} rest="Passé des deux côtés" />
              </>
            ) : (
              <ChartGrid chart={chart} label={describeChart(chart)} />
            )}
          </>
        )
      }
    >
      <div>
        <h2 className="drill__prompt">{describeChart(chart)}</h2>
        <p className="soft">Peins les mains que tu joues : clique ou glisse sur la grille.</p>
      </div>
      <div className="row row--between">
        {brushes.length > 1 ? (
          <Segmented label="Action à peindre" value={brush} options={brushes.map((id) => ({ value: id, label: LABEL[id] }))} onChange={setBrush} />
        ) : (
          <span className="row small">
            <span className="legend__key" style={{ background: ACTION_COLOR[brush] }} aria-hidden /> {LABEL[brush]}
          </span>
        )}
        <Button size="sm" icon={Eraser} disabled={round.answered} onClick={() => setPainting(blank())}>
          Effacer
        </Button>
      </div>
      <RangeGrid label="Ta grille" layers={layers} onPaint={paint} />
      <RangeLegend layers={layers} />
      {!round.answered && (
        <Button variant="primary" size="lg" onClick={correct} disabled={layers.every((layer) => Array.from(layer.weights).every((weight) => weight === 0))}>
          Corriger
        </Button>
      )}
    </DrillFrame>
  );
}
