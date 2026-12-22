import { useMemo, useState } from "react";
import { Calculator, Scale } from "lucide-react";
import { optionLabel } from "../../core/analysis/postflop";
import { isMistake, METHOD_LABEL, type Confidence, type DecisionReview, type ReviewOption } from "../../core/analysis/types";
import { cardsToString } from "../../core/cards";
import { CLASS_NAME, classOf } from "../../core/combos";
import { hasPosition } from "../../core/hand/positions";
import { BOARD_SIZE, STREET_LABEL, type Hand } from "../../core/hand/types";
import { CHARTS } from "../../core/preflop/charts";
import { formatClassRange, rangeFraction } from "../../core/range";
import { describeChart } from "../../core/training/preflop";
import { Button } from "../../ui/Button";
import { Segmented } from "../../ui/Fields";
import { bb, pct, share, signedBb } from "../../ui/format";
import { Badge, Card } from "../../ui/Layout";
import { ChartGrid } from "../../ui/poker/ChartGrid";
import { QualityMark } from "../../ui/poker/QualityMark";
import { RangeGrid, type RangeLayer } from "../../ui/poker/RangeGrid";
import { Term } from "../../ui/Popover";
import { openEquity, openSolver } from "../solver/request";
import { Rephrase } from "./Rephrase";

const CONFIDENCE: Record<Confidence, string> = { haute: "fiabilité haute", moyenne: "fiabilité moyenne", faible: "à prendre comme une indication" };
const RANGE_TAG = { dans: ["pos", "Dans la range"], mixte: ["info", "Parfois jouée"], hors: ["warn", "Hors de la range"] } as const;

export const capital = (text: string) => text.replace(/^./, (letter) => letter.toUpperCase());
const small = (text: string) => text.replace(/^./, (letter) => letter.toLowerCase());

/** Comparaison des options : EV quand elle est connue, sinon fréquence conseillée. */
export function Options({ review, playedLabel = "Ton choix", answer }: { review: DecisionReview; playedLabel?: string; answer?: ReviewOption }) {
  const values = review.options.flatMap((option) => (option.ev === undefined ? [] : [option.ev]));
  const hasEv = values.length > 0;
  const best = hasEv ? Math.max(...values) : 0;
  const span = Math.max(1, best - Math.min(best, ...values));
  const hasFrequency = review.options.some((option) => option.frequency !== undefined);
  // Une estimation ne départage que les écarts nets : quand elle approuve le choix joué, elle ne désigne pas de meilleure option.
  const decisive = review.method !== "estimation" || isMistake(review.quality);
  return (
    <table className="table options">
      <thead>
        <tr>
          <th scope="col">Option</th>
          {hasEv && (
            <th scope="col" className="r">
              <Term word="EV">EV</Term>
            </th>
          )}
          {hasFrequency && (
            <th scope="col" className="r">
              Conseillé
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {review.options.map((option, i) => {
          const top = option.ev !== undefined && option.ev >= best - 0.005 && (decisive || option.played);
          return (
            <tr key={i}>
              <td>
                <span className="options__name">
                  {capital(optionLabel(option, review.pot))}
                  {option.played && <Badge tone="accent">{playedLabel}</Badge>}
                  {option === answer && <Badge tone="info">Ta réponse</Badge>}
                  {top && <Badge tone="pos">Le mieux</Badge>}
                </span>
                {option.ev !== undefined && (
                  <span className="options__bar" aria-hidden>
                    <span style={{ width: `${Math.max(2, 100 - ((best - option.ev) / span) * 92)}%` }} className={top ? "options__fill options__fill--top" : "options__fill"} />
                  </span>
                )}
              </td>
              {hasEv && <td className="r">{option.ev === undefined ? "—" : signedBb(option.ev, 2)}</td>}
              {hasFrequency && <td className="r">{option.frequency === undefined ? "—" : share(option.frequency)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

type View = "tableau" | "adverse" | "mienne";

function Ranges({ hand, review }: { hand: Hand; review: DecisionReview }) {
  const chart = review.chartId ? CHARTS.find((item) => item.id === review.chartId) : undefined;
  const villain = review.villain !== undefined ? hand.players[review.villain] : undefined;
  const views: { value: View; label: string }[] = [];
  if (chart) views.push({ value: "tableau", label: "Tableau" });
  if (review.villainRange && villain) views.push({ value: "adverse", label: "Range adverse" });
  if (review.heroRange) views.push({ value: "mienne", label: "Ta range" });
  const [shown, setShown] = useState<View | undefined>(views[0]?.value);
  const weights = shown === "adverse" ? review.villainRange : review.heroRange;
  const layers = useMemo<RangeLayer[]>(
    () => (weights ? [{ id: "range", label: "Présente", color: shown === "adverse" ? "var(--down)" : "var(--up)", weights }] : []),
    [weights, shown],
  );
  if (!shown) return null;
  const handClass = classOf(...hand.players[hand.hero].cards!);
  return (
    <div className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
      {views.length > 1 && <Segmented label="Range affichée" value={shown} options={views} onChange={setShown} />}
      {shown === "tableau" && chart ? (
        <>
          <p className="small soft">{describeChart(chart)}</p>
          <ChartGrid chart={chart} label={`Tableau : ${describeChart(chart)}`} marked={handClass} />
          {chart.note && <p className="small muted">{chart.note}</p>}
        </>
      ) : (
        weights && (
          <>
            <p className="small soft">
              {shown === "adverse" ? `Mains possibles de ${villain!.name}, d'après ses actions` : "Tes mains possibles, vues par ton adversaire"} : {pct(rangeFraction(weights) * 100, 1)} des mains.
            </p>
            <RangeGrid label={shown === "adverse" ? "Range adverse estimée" : "Ta range perçue"} layers={layers} marked={shown === "mienne" ? handClass : undefined} />
          </>
        )
      )}
    </div>
  );
}

/** Chiffres de la situation : prix, équité, tapis. */
export function Facts({ review }: { review: DecisionReview }) {
  return (
    <dl className="facts">
      <div>
        <dt>Pot</dt>
        <dd>{bb(review.pot)}</dd>
      </div>
      {review.toCall > 0.005 && (
        <div>
          <dt>À payer</dt>
          <dd>{bb(review.toCall)}</dd>
        </div>
      )}
      {review.potOdds !== undefined && review.potOdds > 0 && (
        <div>
          <dt>
            <Term word="cotes du pot">Équité nécessaire</Term>
          </dt>
          <dd>{share(review.potOdds)}</dd>
        </div>
      )}
      {review.equity !== undefined && (
        <div>
          <dt>
            <Term word="équité">Ton équité</Term>
          </dt>
          <dd>{share(review.equity)}</dd>
        </div>
      )}
      <div>
        <dt>
          <Term word="tapis effectif">Tapis effectif</Term>
        </dt>
        <dd>{bb(review.stack)}</dd>
      </div>
    </dl>
  );
}

/** D'où vient le verdict, et jusqu'où s'y fier. */
export function Source({ hand, review }: { hand: Hand; review: DecisionReview }) {
  return (
    <p className="tiny muted">
      {METHOD_LABEL[review.method]}, {CONFIDENCE[review.confidence]}. Main jouée : {CLASS_NAME[classOf(...hand.players[hand.hero].cards!)]}.
    </p>
  );
}

export function DecisionPanel({ hand, review }: { hand: Hand; review: DecisionReview }) {
  const cards = hand.players[hand.hero].cards!;
  const board = hand.board.slice(0, BOARD_SIZE[review.street]);
  const { villain, villainRange, heroRange } = review;
  const open = board.length >= 3 && villain !== undefined && villainRange && heroRange;

  const toSolver = () => {
    if (!open) return;
    // Le solveur attend d'abord le joueur qui parle en premier.
    const last = hasPosition(hand.players[hand.hero].position, hand.players[villain].position, hand.players.length);
    const [mine, other] = [formatClassRange(heroRange), formatClassRange(villainRange)];
    const name = hand.players[villain].name;
    openSolver({
      board,
      ranges: last ? [other, mine] : [mine, other],
      names: last ? [name, "Toi"] : ["Toi", name],
      pot: Math.max(1, review.pot - review.toCall),
      stack: review.stack,
    });
  };

  return (
    <Card>
      <div className="row row--between">
        <h2 className="card__title">
          {STREET_LABEL[review.street]} : {small(review.headline)}
        </h2>
        <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
          {review.rangeTag && <Badge tone={RANGE_TAG[review.rangeTag][0]}>{RANGE_TAG[review.rangeTag][1]}</Badge>}
          <QualityMark quality={review.quality} />
        </span>
      </div>
      {review.evLoss > 0.005 && (
        <p>
          Coût estimé : <strong className="neg num">{signedBb(-review.evLoss, 2)}</strong>
        </p>
      )}
      <p className="soft">{review.detail}</p>
      <Rephrase key={`explication-${review.actionIndex}`} hand={hand} review={review} />

      <Facts review={review} />

      {review.options.length > 0 && <Options review={review} />}
      <Ranges key={review.actionIndex} hand={hand} review={review} />

      {open && (
        <div className="row">
          {board.length >= 4 && review.opponents === 1 && (
            <Button size="sm" icon={Calculator} onClick={toSolver}>
              Ouvrir dans le solveur
            </Button>
          )}
          <Button size="sm" icon={Scale} onClick={() => openEquity({ board, ranges: [cardsToString(cards), formatClassRange(villainRange)] })}>
            Ouvrir dans Équité
          </Button>
        </div>
      )}
      <Source hand={hand} review={review} />
    </Card>
  );
}
