import { useEffect, useMemo } from "react";
import { Calculator, Plus, RotateCcw, X } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { cardsToString, parseCards, type Card } from "../../core/cards";
import { COMBO_COUNT, COMBO_HIGH, COMBO_LOW, comboIndex } from "../../core/combos";
import { describeDraws, drawsOf, outsOf } from "../../core/draws";
import { describeScore, evaluate } from "../../core/evaluator";
import { parseRange } from "../../core/range";
import { createStore, useStore } from "../../data/store";
import { useTask } from "../../workers/useTask";
import { Button } from "../../ui/Button";
import { Segmented } from "../../ui/Fields";
import { fmt, plural, share } from "../../ui/format";
import { Alert, Card as Panel } from "../../ui/Layout";
import { BoardPicker } from "../../ui/poker/BoardPicker";
import { CardPicker } from "../../ui/poker/Cards";
import { RangeEditor } from "../../ui/poker/RangeEditor";
import { equityRequest, openSolver } from "../solver/request";
import { Insights } from "./Insights";

interface Seat {
  id: number;
  mode: "main" | "range";
  cards: Card[];
  notation: string;
}
interface Spot {
  seats: Seat[];
  board: Card[];
}

const START: Spot = {
  seats: [
    { id: 1, mode: "main", cards: parseCards("AhKh"), notation: "" },
    { id: 2, mode: "range", cards: [], notation: "88+, A9s+, KTs+, QTs+, JTs, T9s, AJo+, KQo" },
  ],
  board: [],
};
/** Gardé le temps de la visite : on peut aller lire un cours et revenir. */
const spotStore = createStore<Spot>(START);
const MAX_SEATS = 4;
const COLORS = ["var(--g1)", "var(--g2)", "var(--g3)", "var(--a-allin)"];
const nameOf = (index: number) => `Joueur ${index + 1}`;

function rangeOf(seat: Seat): Float32Array | null {
  if (seat.mode === "range") return seat.notation.trim() ? parseRange(seat.notation).range : new Float32Array(COMBO_COUNT).fill(1);
  if (seat.cards.length < 2) return null;
  const range = new Float32Array(COMBO_COUNT);
  range[comboIndex(seat.cards[0], seat.cards[1])] = 1;
  return range;
}

/** Ce que la main tient déjà, et les cartes qui l'améliorent. */
function Holding({ cards, board }: { cards: [Card, Card]; board: readonly Card[] }) {
  if (board.length < 3) return null;
  const draws = describeDraws(drawsOf(cards, board));
  const outs = board.length < 5 ? outsOf(cards, board).length : 0;
  return (
    <p className="small soft">
      {describeScore(evaluate([...cards, ...board]))}
      {draws && `, ${draws}`}
      {outs > 0 && `. ${plural(outs, "carte l'améliore", "cartes l'améliorent")}`}.
    </p>
  );
}

function SeatCard({ seat, index, board, taken, onChange, onRemove }: { seat: Seat; index: number; board: readonly Card[]; taken: readonly Card[]; onChange: (seat: Seat) => void; onRemove?: () => void }) {
  return (
    <Panel
      title={
        <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
          <span className="legend__key" style={{ background: COLORS[index] }} aria-hidden /> {nameOf(index)}
        </span>
      }
      action={
        <span className="row row--nowrap" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
          <Segmented
            label={`${nameOf(index)} : main ou range`}
            value={seat.mode}
            options={[
              { value: "main", label: "Main" },
              { value: "range", label: "Range" },
            ]}
            onChange={(mode) => onChange({ ...seat, mode })}
          />
          {onRemove && <Button size="sm" variant="ghost" icon={X} aria-label={`Retirer ${nameOf(index)}`} onClick={onRemove} />}
        </span>
      }
    >
      {seat.mode === "main" ? (
        <>
          <CardPicker label={nameOf(index)} value={seat.cards} max={2} dead={taken} onChange={(cards) => onChange({ ...seat, cards })} />
          {seat.cards.length === 2 && <Holding cards={[seat.cards[0], seat.cards[1]]} board={board} />}
        </>
      ) : (
        <>
          <RangeEditor label="Ses mains possibles" value={seat.notation} color={COLORS[index]} onChange={(notation) => onChange({ ...seat, notation })} />
          {!seat.notation.trim() && <p className="small muted">Vide : n'importe quelle main.</p>}
        </>
      )}
    </Panel>
  );
}

const usable = (range: Float32Array, board: readonly Card[]) => range.some((weight, combo) => weight > 0 && !board.includes(COMBO_HIGH[combo]) && !board.includes(COMBO_LOW[combo]));

export default function EquityPage(_: PageRoute) {
  const spot = useStore(spotStore);
  useEffect(() => {
    const request = equityRequest.get();
    if (!request) return;
    equityRequest.set(null);
    // « AhKd » est une main précise, tout le reste est une range.
    spotStore.set({
      board: request.board,
      seats: request.ranges.map((notation, i) => {
        const cards = /^([2-9TJQKA][shdc]){2}$/.test(notation) ? parseCards(notation) : [];
        return { id: i + 1, mode: cards.length ? "main" : "range", cards, notation: cards.length ? "" : notation };
      }),
    });
  }, []);
  const { seats, board } = spot;
  const request = useMemo(() => {
    const ranges = spot.seats.map(rangeOf);
    const ready = ranges.every((range): range is Float32Array => range !== null) && (spot.board.length === 0 || spot.board.length >= 3);
    return ready ? { ranges, board: spot.board, samples: 400_000 } : null;
  }, [spot]);
  const { done, busy, failed } = useTask("equity", request);
  const known = seats.flatMap((seat) => (seat.mode === "main" ? seat.cards : []));
  const result = done?.output;
  const names = seats.map((_, i) => nameOf(i));
  const change = (seat: Seat) => spotStore.set((previous) => ({ ...previous, seats: previous.seats.map((item) => (item.id === seat.id ? seat : item)) }));
  const missing = seats.some((seat) => seat.mode === "main" && seat.cards.length < 2);
  const partial = board.length === 1 || board.length === 2;
  const notationOf = (seat: Seat) => (seat.mode === "main" ? cardsToString(seat.cards) : seat.notation);

  return (
    <Page
      width="wide"
      title="Équité"
      lead="Les chances de gagner de chaque main ou de chaque range, avec ou sans board."
      actions={
        <Button icon={RotateCcw} onClick={() => spotStore.set({ seats: START.seats.map((seat) => ({ ...seat, cards: [], notation: "" })), board: [] })}>
          Tout effacer
        </Button>
      }
    >
      <div className="odds" aria-live="polite" aria-busy={busy}>
        {missing || partial ? (
          <p className="muted">{partial ? "Un board compte trois, quatre ou cinq cartes." : "Choisis deux cartes pour chaque main."}</p>
        ) : failed ? (
          <p className="neg">Le calcul a échoué. Change une carte pour relancer.</p>
        ) : !result ? (
          done && !busy ? (
            <p className="neg">{done.input.ranges.some((range) => !usable(range, board)) ? "Une range est vide sur ce board." : "Deux joueurs ont la même carte."}</p>
          ) : (
            <span className="row muted" role="status">
              <span className="spinner" aria-hidden /> Calcul…
            </span>
          )
        ) : (
          <>
            <div className="odds__players">
              {result.equity.map((value, i) => (
                <div key={i} className="odds__player">
                  <span className="small soft row row--nowrap" style={{ "--gap": "6px" } as React.CSSProperties}>
                    <span className="legend__key" style={{ background: COLORS[i] }} aria-hidden /> {nameOf(i)}
                  </span>
                  <span className="odds__value num">{share(value, 1)}</span>
                  {result.win && result.tie && (
                    <span className="tiny muted num">
                      Gagne {share(result.win[i], 1)}, partage {share(result.tie[i], 1)}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="odds__bar" aria-hidden>
              {result.equity.map((value, i) => (
                <span key={i} style={{ flexGrow: value, background: COLORS[i] }} />
              ))}
            </div>
            <span className="tiny muted">
              {result.method === "exact" ? "Calcul exact, toutes les cartes à venir comprises." : `Simulation de ${fmt(result.samples, 0)} coups, précise à ±${fmt(Math.max(...result.stderr) * 196, 2)} point.`}
            </span>
          </>
        )}
      </div>

      <Panel
        title="Board"
        action={
          board.length >= 4 &&
          seats.length === 2 && (
            <Button size="sm" icon={Calculator} onClick={() => openSolver({ board, ranges: [notationOf(seats[0]), notationOf(seats[1])], names: ["Joueur 1", "Joueur 2"] })}>
              Ouvrir dans le solveur
            </Button>
          )
        }
      >
        <BoardPicker
          value={board}
          dead={known}
          onChange={(cards) => spotStore.set((previous) => ({ ...previous, board: cards }))}
          random={[
            { count: 3, label: "Flop au hasard" },
            { count: 5, label: "Board complet" },
          ]}
        />
      </Panel>

      <div className="grid" style={{ "--min": "min(100%, 420px)", "--gap": "var(--s5)" } as React.CSSProperties}>
        {seats.map((seat, i) => (
          <SeatCard
            key={seat.id}
            seat={seat}
            index={i}
            board={board}
            taken={[...board, ...known.filter((card) => !(seat.mode === "main" && seat.cards.includes(card)))]}
            onChange={change}
            onRemove={seats.length > 2 ? () => spotStore.set((previous) => ({ ...previous, seats: previous.seats.filter((item) => item.id !== seat.id) })) : undefined}
          />
        ))}
      </div>
      {seats.length < MAX_SEATS && (
        <div className="center">
          <Button icon={Plus} onClick={() => spotStore.set((previous) => ({ ...previous, seats: [...previous.seats, { id: Math.max(...previous.seats.map((seat) => seat.id)) + 1, mode: "range", cards: [], notation: "" }] }))}>
            Ajouter un joueur
          </Button>
        </div>
      )}

      {result && !missing && !partial && done && <Insights result={result} ranges={done.input.ranges} board={done.input.board} names={names} colors={COLORS} />}
      {seats.length > 2 && <Alert>À trois joueurs ou plus, le calcul est une simulation : sa précision est affichée sous les résultats.</Alert>}
    </Page>
  );
}
