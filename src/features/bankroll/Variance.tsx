/** Simulateur : des centaines de joueurs au même niveau, pour voir ce que la chance seule peut faire. */
import { useMemo } from "react";
import { UserRound } from "lucide-react";
import { summarize } from "../../core/stats/aggregate";
import { bankrollFor, outcomeRoi, riskOfRuin, spinOutcomes, tournamentOutcomes, tournamentRuin, type Outcome, type VarianceResult } from "../../core/variance/variance";
import { useLibrary } from "../../data/library";
import { sourceOf } from "../../data/scope";
import { createStore, useStore } from "../../data/store";
import { useTask } from "../../workers/useTask";
import { LineChart } from "../../ui/charts/LineChart";
import { Button } from "../../ui/Button";
import { NumberField, Segmented, Slider } from "../../ui/Fields";
import { fmt, gainTone, plural, share, signedNumber, signedPct } from "../../ui/format";
import { Alert, Card, Stat } from "../../ui/Layout";
import { Term } from "../../ui/Popover";

type Game = "cash" | "tournoi" | "spin";
interface VarianceSpot {
  game: Game;
  winRate: number;
  deviation: number;
  hands: number;
  entrants: number;
  roi: number;
  rake: number;
  tournaments: number;
  winChance: number;
  spins: number;
  /** Capital, en caves de 100 bb ou en droits d'entrée. */
  capital: Record<Game, number>;
}

const spotStore = createStore<VarianceSpot>({
  game: "cash",
  winRate: 5,
  deviation: 90,
  hands: 50_000,
  entrants: 180,
  roi: 15,
  rake: 10,
  tournaments: 1_000,
  winChance: 36,
  spins: 1_000,
  capital: { cash: 30, tournoi: 100, spin: 130 },
});

/** Capital qui ramène le risque de ruine sous 5 %, ou `null` si le joueur est perdant. */
function safeEntries(outcomes: readonly Outcome[]): number | null {
  if (outcomeRoi(outcomes) <= 0) return null;
  for (let entries = 10; entries <= 20_000; entries = Math.ceil(entries * 1.05)) if (tournamentRuin(outcomes, entries) <= 0.05) return entries;
  return null;
}

interface ResultsProps {
  result: VarianceResult;
  /** « mains », « tournois ». */
  volume: (count: number) => string;
  amount: (value: number) => string;
  signed: (value: number) => string;
}

function Results({ result, volume, amount, signed }: ResultsProps) {
  const { bands, steps } = result;
  return (
    <Card title="Mille cinq cents joueurs comme toi" note="Même niveau, mêmes décisions : seule la chance les sépare.">
      <LineChart
        label="Résultats possibles selon la chance"
        series={[
          ...result.paths.slice(0, 5).map((values, i) => ({ id: `parcours-${i}`, label: `Parcours ${i + 1}`, color: "var(--g1)", values, faint: true })),
          { id: "median", label: "Joueur du milieu", color: "var(--g1)", values: bands.p50 },
        ]}
        bands={[
          { label: "19 joueurs sur 20", low: bands.p2, high: bands.p97 },
          { label: "7 joueurs sur 10", low: bands.p15, high: bands.p85 },
        ]}
        x={(i) => volume(steps[i])}
        xTicks={[
          { index: 0, label: "Départ" },
          { index: steps.length - 1, label: volume(steps[steps.length - 1]) },
        ]}
        format={signed}
        height={300}
      />
      <div className="stats">
        <Stat label="Gain moyen" value={signed(result.expected)} tone={gainTone(result.expected)} />
        <Stat label="Finissent perdants" value={share(result.lossProbability)} />
        <Stat label="Pire descente habituelle" value={amount(result.downswing.median)} note="La moitié des joueurs vit pire" />
        <Stat label="Un joueur sur vingt" value={amount(result.downswing.worst5)} note="descend encore plus bas" />
      </div>
    </Card>
  );
}

interface CapitalProps {
  value: number;
  unit: string;
  risk: number;
  safe: number | null;
  onChange: (value: number) => void;
}

function Capital({ value, unit, risk, safe, onChange }: CapitalProps) {
  return (
    <Card title="Ton capital tient-il le coup ?" note="En jouant toujours à la même limite, sans jamais redescendre.">
      <NumberField title="Capital" value={value} min={1} max={100_000} unit={unit} onChange={onChange} />
      <div className="stats">
        <Stat label="Risque de tout perdre" value={safe === null ? "100 %" : risk < 0.001 ? "Moins de 0,1 %" : share(risk, 1)} tone={safe === null || risk > 0.1 ? "neg" : risk < 0.05 ? "pos" : undefined} />
        <Stat label="Capital pour 5 % de risque" value={safe === null ? "Aucun" : `${fmt(safe, 0)} ${unit}`} />
      </div>
      {safe === null ? (
        <p className="small soft">Aucun capital ne suffit à un joueur perdant : la priorité est de progresser, à la plus petite limite.</p>
      ) : (
        <p className="small muted">Descendre de limite quand le capital baisse réduit beaucoup ce risque.</p>
      )}
    </Card>
  );
}

const bb = (value: number) => `${fmt(value, 0)} bb`;
const entries = (value: number) => plural(Math.round(value), "entrée");

export function Variance() {
  const spot = useStore(spotStore);
  const change = (changes: Partial<VarianceSpot>) => spotStore.set((previous) => ({ ...previous, ...changes }));
  const setCapital = (value: number) => change({ capital: { ...spot.capital, [spot.game]: value } });
  const { game, winRate, deviation, hands, entrants, roi, rake, tournaments, winChance, spins } = spot;

  const rows = useLibrary((state) => state.rows);
  const mine = useMemo(() => summarize(rows.filter((row) => row.format === "cash" && sourceOf(row.room) === "reelles")), [rows]);

  const cashInput = useMemo(() => (game === "cash" ? { winRate, deviation, hands } : null), [game, winRate, deviation, hands]);
  const outcomes = useMemo(() => (game === "spin" ? spinOutcomes(winChance / 100) : tournamentOutcomes(entrants, roi / 100, rake / 100)), [game, winChance, entrants, roi, rake]);
  const count = game === "spin" ? spins : tournaments;
  const tournamentInput = useMemo(() => (game === "cash" ? null : { outcomes, count }), [game, outcomes, count]);
  const cash = useTask("cashVariance", cashInput);
  const tournament = useTask("tournamentVariance", tournamentInput);
  const { done, busy, failed } = game === "cash" ? cash : tournament;

  return (
    <>
      <Segmented
        label="Format"
        value={game}
        options={[
          { value: "cash", label: "Cash game" },
          { value: "tournoi", label: "Tournois" },
          { value: "spin", label: "Expresso / Spin" },
        ]}
        onChange={(next: Game) => change({ game: next })}
      />
      <div className="split split--controls">
        <div className="stack" style={{ "--gap": "var(--s5)", opacity: busy && done ? 0.6 : 1 } as React.CSSProperties} aria-busy={busy}>
          {failed ? (
            <Alert tone="neg">La simulation a échoué. Change un réglage pour la relancer.</Alert>
          ) : done ? (
            game === "cash" ? (
              <Results result={done.output} volume={(value) => plural(value, "main")} amount={bb} signed={(value) => `${signedNumber(value, 0)} bb`} />
            ) : (
              <Results result={done.output} volume={(value) => plural(value, "tournoi")} amount={entries} signed={(value) => `${signedNumber(value, 0)} ${Math.abs(value) >= 1.5 ? "entrées" : "entrée"}`} />
            )
          ) : (
            <div className="loading" role="status">
              <span className="spinner" aria-hidden /> Simulation…
            </div>
          )}
          {game === "cash" ? (
            <Capital
              value={spot.capital.cash}
              unit="caves"
              risk={riskOfRuin(winRate, deviation, spot.capital.cash * 100)}
              safe={winRate > 0 ? Math.ceil(bankrollFor(winRate, deviation, 0.05) / 100) : null}
              onChange={setCapital}
            />
          ) : (
            <Capital value={spot.capital[game]} unit="entrées" risk={tournamentRuin(outcomes, spot.capital[game])} safe={safeEntries(outcomes)} onChange={setCapital} />
          )}
        </div>
        <Card title="Ton niveau">
          {game === "cash" && (
            <>
              <NumberField title={<Term word="bb/100">Gain pour 100 mains</Term>} value={winRate} min={-50} max={50} unit="bb" hint="3 à 6 bb : un bon joueur gagnant." onChange={(value) => change({ winRate: value })} />
              <NumberField title="Écart type pour 100 mains" value={deviation} min={20} max={300} unit="bb" hint="80 à 100 bb à six joueurs, 120 et plus en duel." onChange={(value) => change({ deviation: value })} />
              <NumberField title="Volume" value={hands} min={100} max={5_000_000} unit="mains" onChange={(value) => change({ hands: Math.round(value) })} />
              {mine.hands >= 500 && (
                <Button size="sm" icon={UserRound} onClick={() => change({ winRate: Math.round(mine.winRate * 10) / 10, deviation: Math.round(Math.min(300, Math.max(20, mine.deviation))) })}>
                  Reprendre mes chiffres ({plural(mine.hands, "main")})
                </Button>
              )}
            </>
          )}
          {game === "tournoi" && (
            <>
              <NumberField title="Joueurs par tournoi" value={entrants} min={2} max={20_000} onChange={(value) => change({ entrants: Math.round(value) })} />
              <NumberField title={<Term word="ROI">Ton retour sur investissement</Term>} value={roi} min={-100} max={300} unit="%" hint="10 à 30 % : un bon joueur gagnant." onChange={(value) => change({ roi: value })} />
              <NumberField title="Frais de la room" value={rake} min={0} max={30} unit="%" onChange={(value) => change({ rake: value })} />
              <NumberField title="Volume" value={tournaments} min={10} max={50_000} unit="tournois" onChange={(value) => change({ tournaments: Math.round(value) })} />
            </>
          )}
          {game === "spin" && (
            <>
              <div className="picker__line">
                <span className="picker__title">Tournois gagnés : {fmt(winChance, 1)} %</span>
                <Slider label="Part de tournois gagnés" value={winChance} min={28} max={46} step={0.5} text={`${fmt(winChance, 1)} %`} onChange={(value) => change({ winChance: value })} />
                <p className="small muted">Un joueur moyen gagne un Expresso sur trois : 33,3 %.</p>
              </div>
              <div className="stats">
                <Stat label="Retour sur investissement" value={signedPct(outcomeRoi(outcomes) * 100, 1)} tone={gainTone(outcomeRoi(outcomes) * 100)} />
              </div>
              <NumberField title="Volume" value={spins} min={10} max={100_000} unit="tournois" onChange={(value) => change({ spins: Math.round(value) })} />
              <p className="small muted">Répartition habituelle des multiplicateurs ; elle varie selon la room et la limite.</p>
            </>
          )}
        </Card>
      </div>
      <p className="small muted">
        <a className="link" href="#/cours/variance">
          Cours : ce qu'il faut accepter de la variance
        </a>
      </p>
    </>
  );
}
