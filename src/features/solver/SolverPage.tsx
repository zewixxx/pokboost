import { useEffect, useMemo, useState } from "react";
import { BookOpen, Play, RefreshCw, Square } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { cardsLabel } from "../../core/cards";
import { buildTree } from "../../core/solver/tree";
import { useStore } from "../../data/store";
import { Button, LinkButton } from "../../ui/Button";
import { NumberField, Segmented, Switch, TextField } from "../../ui/Fields";
import { bb, fmt, plural } from "../../ui/format";
import { Alert, Card, Progress } from "../../ui/Layout";
import { scrollToTop } from "../../ui/motion";
import { BoardPicker } from "../../ui/poker/BoardPicker";
import { RangeEditor } from "../../ui/poker/RangeEditor";
import { Explorer } from "./Explorer";
import { solverRequest } from "./request";
import { cancelSolve, DEFAULT_NAMES, inputOf, problemWith, solve, solverState, spot as spotStore, type Precision, type SolverSpot } from "./state";

const BETS = [25, 33, 50, 75, 100, 150];
const RAISES = [50, 60, 100];
const MOST = 3;

const PRECISIONS: { value: Precision; label: string }[] = [
  { value: "rapide", label: "Rapide" },
  { value: "normale", label: "Normale" },
  { value: "fine", label: "Fine" },
];

/** Choix de plusieurs tailles, trois au plus : au-delà, l'arbre grossit sans rien apprendre de plus. */
function Sizes({ label, all, value, onChange }: { label: string; all: number[]; value: number[]; onChange: (sizes: number[]) => void }) {
  return (
    <div className="picker__line">
      <span className="picker__title">{label}</span>
      <div className="row" role="group" aria-label={label} style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
        {all.map((size) => {
          const on = value.includes(size);
          return (
            <button key={size} type="button" className="chip" aria-pressed={on} disabled={!on && value.length >= MOST} onClick={() => onChange(on ? value.filter((other) => other !== size) : [...value, size].sort((a, b) => a - b))}>
              {size} %
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Setup({ spot, onSolve }: { spot: SolverSpot; onSolve: () => void }) {
  const change = (changes: Partial<SolverSpot>) => spotStore.set((previous) => ({ ...previous, ...changes }));
  const problem = useMemo(() => problemWith(spot), [spot]);
  const nodes = useMemo(() => (problem ? 0 : buildTree(inputOf(spot)).nodes.length), [spot, problem]);
  const setRange = (index: 0 | 1, notation: string) =>
    spotStore.set((previous) => ({ ...previous, ranges: index === 0 ? [notation, previous.ranges[1]] : [previous.ranges[0], notation] }));
  const setName = (index: 0 | 1, name: string) => change({ names: index === 0 ? [name, spot.names[1]] : [spot.names[0], name] });

  return (
    <>
      <div className="split">
        <Card title="Board" note="Quatre cartes pour étudier la turn et la river, cinq pour la river seule.">
          <BoardPicker
            value={spot.board}
            onChange={(board) => change({ board })}
            random={[
              { count: 4, label: "Turn au hasard" },
              { count: 5, label: "River au hasard" },
            ]}
          />
        </Card>
        <Card title="Pot et tapis">
          <div className="grid" style={{ "--min": "130px", "--gap": "var(--s3)" } as React.CSSProperties}>
            <NumberField title="Pot" value={spot.pot} min={0.5} max={2000} unit="bb" onChange={(pot) => change({ pot })} />
            <NumberField title="Tapis restant" value={spot.stack} min={0.5} max={5000} unit="bb" onChange={(stack) => change({ stack })} />
          </div>
          <p className="small muted">Le tapis restant est celui du joueur le plus court, derrière le pot.</p>
        </Card>
      </div>

      <div className="grid" style={{ "--min": "min(100%, 420px)", "--gap": "var(--s5)" } as React.CSSProperties}>
        {([0, 1] as const).map((index) => (
          <Card key={index} title={index === 0 ? "Parle en premier" : "Parle en dernier"}>
            <TextField label="Nom" value={spot.names[index]} maxLength={24} onChange={(name) => setName(index, name)} />
            <RangeEditor label="Ses mains à ce moment du coup" value={spot.ranges[index]} color={index === 0 ? "var(--g1)" : "var(--g2)"} onChange={(notation) => setRange(index, notation)} />
          </Card>
        ))}
      </div>

      <Card title="Mises possibles" note="Deux tailles suffisent presque toujours : le gain d'une troisième est minime.">
        <Sizes label="Mises, en part du pot" all={BETS} value={spot.bets} onChange={(bets) => change({ bets })} />
        <Sizes label="Relances, en part du pot" all={RAISES} value={spot.raises} onChange={(raises) => change({ raises })} />
        <Switch label="Tapis toujours possible" checked={spot.allIn} onChange={(allIn) => change({ allIn })} />
        <div className="row" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
          <div className="picker__line">
            <span className="picker__title">Relances par rue</span>
            <Segmented
              label="Relances par rue"
              value={String(spot.maxRaises)}
              options={["1", "2", "3"].map((value) => ({ value, label: value }))}
              onChange={(value) => change({ maxRaises: Number(value) })}
            />
          </div>
          <div className="picker__line">
            <span className="picker__title">Précision</span>
            <Segmented label="Précision" value={spot.precision} options={PRECISIONS} onChange={(precision) => change({ precision })} />
          </div>
        </div>
        {problem ? (
          <Alert tone="warn">{problem}</Alert>
        ) : (
          <p className="small muted">
            {plural(nodes, "point de décision", "points de décision")}.{" "}
            {spot.board.length === 5 ? "Une river se résout en une à deux secondes." : spot.precision === "fine" ? "Turn en précision fine : compte une à deux minutes." : "Turn : compte de dix à quarante secondes."}
          </p>
        )}
        <div>
          <Button variant="boost" size="lg" icon={Play} disabled={problem !== null} onClick={onSolve}>
            Résoudre
          </Button>
        </div>
      </Card>
    </>
  );
}

export default function SolverPage(_: PageRoute) {
  const spot = useStore(spotStore);
  const state = useStore(solverState);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const request = solverRequest.get();
    if (!request) return;
    solverRequest.set(null);
    cancelSolve();
    spotStore.set((previous) => ({
      ...previous,
      board: request.board,
      ranges: request.ranges,
      names: request.names ?? DEFAULT_NAMES,
      pot: request.pot ?? previous.pot,
      stack: request.stack ?? previous.stack,
    }));
  }, []);

  const { solution, solving, progress, failed } = state;
  const showSetup = editing || (!solution && !solving);
  const run = () => {
    setEditing(false);
    void solve(spot);
    scrollToTop();
  };

  return (
    <Page
      width="wide"
      title="Solveur"
      lead="La stratégie d'équilibre à la turn et à la river, calculée sur ton appareil."
      actions={
        solution && !editing ? (
          <Button icon={RefreshCw} onClick={() => setEditing(true)}>
            Changer la situation
          </Button>
        ) : (
          <LinkButton icon={BookOpen} variant="ghost" to="cours/travailler-au-solveur">
            Bien s'en servir
          </LinkButton>
        )
      }
    >
      {failed && (
        <Alert tone="neg" title="Le calcul s'est arrêté">
          La mémoire disponible n'a sans doute pas suffi. Retire une taille de mise, resserre les ranges, ou pars de la river.
        </Alert>
      )}
      {solving && (
        <Card title={`Calcul en cours : ${cardsLabel(spot.board)}`} action={<Button icon={Square} onClick={cancelSolve}>Arrêter</Button>}>
          <Progress value={progress ? Math.min(1, 1 / Math.max(1, Math.log2(1 + progress.exploitability * 2))) : 0.02} label="Avancement du calcul" />
          <p className="small muted" role="status">
            {progress ? `${fmt(progress.iteration, 0)} passages, encore à ${fmt(progress.exploitability, 2)} % du pot de l'équilibre.` : "Préparation de l'arbre…"}
          </p>
        </Card>
      )}
      {solution && !editing && (
        <>
          <p className="soft">
            {cardsLabel(solution.spot.board)}, pot de {bb(solution.spot.pot)}, {bb(solution.spot.stack)} derrière. {solution.spot.names[0]} parle en premier, contre {solution.spot.names[1]}.
          </p>
          <Explorer key={solution.summary.milliseconds + solution.summary.iterations} solution={solution} />
        </>
      )}
      {showSetup && <Setup spot={spot} onSolve={run} />}
      {editing && (
        <div>
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Revenir à la solution
          </Button>
        </div>
      )}
    </Page>
  );
}
