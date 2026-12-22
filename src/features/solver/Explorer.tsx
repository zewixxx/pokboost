/** Lecture d'une solution : on descend l'arbre action par action, et la stratégie s'affiche main par main. */
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, RotateCcw } from "lucide-react";
import { cardsLabel, type Card } from "../../core/cards";
import { CLASS_COMBOS, CLASS_COUNT, CLASS_NAME, COMBO_HIGH, COMBO_LOW, COMBOS_OF_CLASS } from "../../core/combos";
import type { NodeReport } from "../../core/solver/solver";
import type { ActionNode } from "../../core/solver/tree";
import { solverChannel } from "../../workers/engine";
import { Button } from "../../ui/Button";
import { Segmented } from "../../ui/Fields";
import { bb, fmt, share, signedBb, signedNumber } from "../../ui/format";
import { Alert, Card as Panel, Stat } from "../../ui/Layout";
import { CardPicker } from "../../ui/poker/Cards";
import { actionColors, solverActionLabel } from "../../ui/poker/labels";
import { RangeGrid, RangeLegend, ShareBar, type RangeLayer } from "../../ui/poker/RangeGrid";
import { Term } from "../../ui/Popover";
import { placeAt, type Solution } from "./state";

type View = "strategie" | "ev" | "equite" | "adverse";
const VIEWS: { value: View; label: string }[] = [
  { value: "strategie", label: "Stratégie" },
  { value: "ev", label: "EV" },
  { value: "equite", label: "Équité" },
  { value: "adverse", label: "Range adverse" },
];

interface ByClass {
  presence: Float32Array;
  strategy: Float32Array[];
  ev: Float32Array;
  equity: Float32Array;
  opponent: Float32Array;
}

/** Moyenne des combinaisons de chaque case, pondérée par leur présence dans la range. */
function byClass(report: NodeReport): ByClass {
  const presence = new Float32Array(CLASS_COUNT);
  const strategy = report.actions.map(() => new Float32Array(CLASS_COUNT));
  const ev = new Float32Array(CLASS_COUNT);
  const equity = new Float32Array(CLASS_COUNT);
  const opponent = new Float32Array(CLASS_COUNT);
  for (let id = 0; id < CLASS_COUNT; id++) {
    let total = 0;
    for (const combo of COMBOS_OF_CLASS[id]) {
      const weight = report.weight[combo];
      opponent[id] += report.opponentWeight[combo];
      if (!(weight > 0)) continue;
      total += weight;
      equity[id] += weight * report.equity[combo];
      report.actions.forEach((_, k) => {
        strategy[k][id] += weight * report.strategy[k][combo];
        ev[id] += weight * report.strategy[k][combo] * report.ev[k][combo];
      });
    }
    opponent[id] /= CLASS_COMBOS[id];
    if (total > 0) {
      presence[id] = total / CLASS_COMBOS[id];
      equity[id] /= total;
      ev[id] /= total;
      strategy.forEach((weights) => (weights[id] /= total));
    }
  }
  return { presence, strategy, ev, equity, opponent };
}

/** Détail d'une case : chaque combinaison de couleurs joue parfois différemment. */
function Combos({ report, handClass, colors }: { report: NodeReport; handClass: number; colors: string[] }) {
  const combos = COMBOS_OF_CLASS[handClass].filter((combo) => report.weight[combo] > 0.001);
  if (combos.length === 0) return <p className="small muted">{CLASS_NAME[handClass]} n'est pas dans la range à ce moment du coup.</p>;
  return (
    <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">{CLASS_NAME[handClass]}</th>
            <th scope="col" className="r">
              Équité
            </th>
            {report.actions.map((action, k) => (
              <th key={k} scope="col" className="r">
                <span className="legend__key" style={{ background: colors[k], display: "inline-block", marginInlineEnd: 6 }} aria-hidden />
                {solverActionLabel(action, false)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...combos].map((combo) => {
            const best = Math.max(...report.ev.map((values) => values[combo]));
            return (
              <tr key={combo}>
                <td className="strong">{cardsLabel([COMBO_HIGH[combo], COMBO_LOW[combo]])}</td>
                <td className="r">{share(report.equity[combo])}</td>
                {report.actions.map((_, k) => (
                  <td key={k} className="r">
                    <span className={report.strategy[k][combo] > 0.5 ? "strong" : report.strategy[k][combo] < 0.005 ? "muted" : undefined}>{share(report.strategy[k][combo])}</span>
                    <span className="tiny muted" style={{ display: "block" }}>
                      {signedBb(report.ev[k][combo], 2)}
                      {report.ev[k][combo] >= best - 0.005 && " ✓"}
                    </span>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="tiny muted">Sous chaque fréquence, le gain moyen de l'action. ✓ : la meilleure, ou à égalité.</p>
    </div>
  );
}

export function Explorer({ solution }: { solution: Solution }) {
  const { tree, spot, summary } = solution;
  const [path, setPath] = useState<number[]>([]);
  const [river, setRiver] = useState<Card | null>(null);
  const [report, setReport] = useState<NodeReport | null>(null);
  const [view, setView] = useState<View>("strategie");
  const [selected, setSelected] = useState<number | null>(null);
  const { node, needsRiver } = useMemo(() => placeAt(tree, path, river), [tree, path, river]);

  useEffect(() => {
    let active = true;
    if (node.kind !== "action") {
      setReport(null);
      return;
    }
    void solverChannel
      .run("inspect", { path, ...(river !== null ? { river } : {}) })
      .then((next) => active && setReport(next))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [node, path, river]);

  /** Étapes franchies, avec le nom du joueur et son action. */
  const steps = useMemo(
    () =>
      path.map((index, i) => {
        const at = placeAt(tree, path.slice(0, i), river).node as ActionNode;
        return { player: spot.names[at.player], label: solverActionLabel(at.actions[index], false), street: at.street };
      }),
    [tree, path, river, spot.names],
  );
  const back = (length: number) => {
    const kept = path.slice(0, length);
    setPath(kept);
    // Revenir avant la river : la carte n'est plus choisie.
    if (spot.board.length === 4 && river !== null && !kept.some((_, i) => (placeAt(tree, kept.slice(0, i + 1), river).node as ActionNode).street === "river")) setRiver(null);
  };

  const classes = useMemo(() => (report ? byClass(report) : null), [report]);
  const colors = useMemo(() => (report ? actionColors(report.actions) : []), [report]);
  const layers = useMemo<RangeLayer[]>(() => {
    if (!classes || !report) return [];
    if (view === "adverse") return [{ id: "adverse", label: "Présente", color: "var(--down)", weights: classes.opponent }];
    return report.actions.map((action, k) => ({ id: String(k), label: solverActionLabel(action, false), color: colors[k], weights: classes.strategy[k] }));
  }, [classes, report, colors, view]);
  const figure = useMemo(() => {
    if (!classes || view === "strategie" || view === "adverse") return undefined;
    return (id: number) => (classes.presence[id] > 0.004 ? (view === "ev" ? fmt(classes.ev[id], 1) : share(classes.equity[id])) : null);
  }, [classes, view]);

  return (
    <>
      <Panel tight>
        <nav className="trail" aria-label="Déroulé du coup">
          <button type="button" className="trail__step" aria-current={path.length === 0 ? "step" : undefined} onClick={() => back(0)}>
            Début
          </button>
          {steps.map((step, i) => (
            <span key={i} className="row row--nowrap" style={{ "--gap": "4px" } as React.CSSProperties}>
              <ChevronRight size={14} aria-hidden className="muted" />
              <button type="button" className="trail__step" aria-current={path.length === i + 1 ? "step" : undefined} onClick={() => back(i + 1)}>
                <span className="muted">{step.player}</span> {step.label}
              </button>
            </span>
          ))}
          {river !== null && spot.board.length === 4 && (
            <span className="row row--nowrap" style={{ "--gap": "4px" } as React.CSSProperties}>
              <ChevronRight size={14} aria-hidden className="muted" />
              <button type="button" className="trail__step" onClick={() => setRiver(null)} title="Changer la carte de river">
                River {cardsLabel([river])}
              </button>
            </span>
          )}
        </nav>
      </Panel>

      {needsRiver ? (
        <Panel title="Quelle carte à la river ?" note="La solution couvre toutes les suites : choisis celle que tu veux étudier.">
          <CardPicker label="River" value={[]} max={1} dead={spot.board} onChange={(cards) => setRiver(cards[0] ?? null)} />
          {summary.megabytes > 0 && spot.precision !== "fine" && <p className="small muted">En précision rapide ou normale, seule une river sur deux est calculée. Si une carte ne donne rien, prends le même rang dans une autre couleur.</p>}
        </Panel>
      ) : node.kind !== "action" ? (
        <Alert
          title={node.kind === "fold" ? `${spot.names[node.winner]} remporte le pot` : "Abattage"}
          action={
            <Button size="sm" icon={RotateCcw} onClick={() => back(0)}>
              Revenir au début
            </Button>
          }
        >
          {node.kind === "fold" ? "L'autre joueur a passé." : "Plus aucune décision : les cartes parlent."}
        </Alert>
      ) : !report || !classes ? (
        <div className="loading" role="status">
          {river !== null && spot.board.length === 4 ? (
            <Alert tone="warn" title="River non calculée" action={<Button size="sm" onClick={() => setRiver(null)}>Choisir une autre carte</Button>}>
              Cette carte ne fait pas partie de l'échantillon. Prends le même rang dans une autre couleur, ou relance en précision fine.
            </Alert>
          ) : (
            <>
              <span className="spinner" aria-hidden /> Lecture de la solution…
            </>
          )}
        </div>
      ) : (
        <div className="split">
          <Panel
            title={`${spot.names[report.player]} : que faire ?`}
            note={`${report.street === "turn" ? "Turn" : "River"}, pot de ${bb(report.currentPot)}${report.toCall > 0 ? `, ${bb(report.toCall)} à payer` : ""}.`}
            action={<Segmented label="Affichage de la grille" value={view} options={VIEWS} onChange={setView} />}
          >
            <RangeGrid
              label={view === "adverse" ? "Range de l'adversaire" : "Stratégie par main"}
              layers={layers}
              presence={view === "adverse" ? undefined : classes.presence}
              selected={selected}
              onSelect={setSelected}
              figure={figure}
            />
            {view === "adverse" ? (
              <RangeLegend layers={layers} rest="Absente" />
            ) : (
              <ShareBar items={report.actions.map((action, k) => ({ id: String(k), label: solverActionLabel(action, false), color: colors[k], part: action.frequency }))} />
            )}
            {selected === null ? <p className="small muted">Touche une main pour voir chaque combinaison.</p> : <Combos report={report} handClass={selected} colors={colors} />}
          </Panel>
          <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
            <Panel title="Continuer le coup" note="Choisis une action pour voir la réponse.">
              <div className="stack" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
                {report.actions.map((action, k) => (
                  <button key={k} type="button" className="branch" onClick={() => setPath([...path, k])}>
                    <span className="legend__key" style={{ background: colors[k] }} aria-hidden />
                    <span className="grow">{solverActionLabel(action)}</span>
                    <strong className="num">{share(action.frequency)}</strong>
                    <ChevronRight size={16} aria-hidden className="muted" />
                  </button>
                ))}
              </div>
            </Panel>
            <Panel title="En moyenne" tight>
              <div className="stats">
                <Stat label={<Term word="EV">EV</Term>} value={bb(report.playerEv, 2)} note={`${share(report.playerEv / report.currentPot)} du pot`} />
                <Stat label={<Term word="équité">Équité</Term>} value={share(report.playerEquity)} note={`EV − équité : ${signedNumber((report.playerEv / report.currentPot - report.playerEquity) * 100, 0)} pts`} />
              </div>
              <p className="small muted">Quand l'EV dépasse l'équité, la position ou les mains fortes permettent de gagner plus que sa part.</p>
            </Panel>
            <p className="small muted">
              Solution à <Term word="exploitabilité">{fmt(summary.exploitability, 2)} % du pot</Term> de l'équilibre, en {fmt(summary.iterations, 0)} passages et {fmt(summary.milliseconds / 1000, 1)} s.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
