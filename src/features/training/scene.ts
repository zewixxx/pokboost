/** Met en scène une question préflop : qui est où, qui a misé, qui a passé. */
import type { Card } from "../../core/cards";
import { positionsFor, POSITION_LABEL, type Position } from "../../core/hand/positions";
import type { ChartSpec } from "../../core/preflop/charts";
import type { PushQuestion } from "../../core/training/preflop";
import { bb } from "../../ui/format";
import type { SeatView } from "../../ui/poker/TableScene";

export interface Scene {
  seats: SeatView[];
  pot: number;
  caption: string;
}

/** Nom court d'un siège : les premiers de parole gardent leur sigle, trop long en toutes lettres. */
const seatLabel = (position: Position): string => (/^(UTG|MP)/.test(position) ? position : POSITION_LABEL[position]);

interface SceneSetup {
  players: number;
  hero: number;
  cards: readonly [Card, Card];
  depth: number;
  ante: number;
  /** Mises déjà posées, par siège dans l'ordre de parole préflop. */
  bets: Record<number, number>;
  badges: Record<number, NonNullable<SeatView["badge"]>>;
  folded: (index: number) => boolean;
  caption: string;
}

function build({ players, hero, cards, depth, ante, bets, badges, folded, caption }: SceneSetup): Scene {
  const order = positionsFor(players);
  const seats = order.map((position, index): SeatView => {
    const blind = index === players - 1 ? 1 : index === players - 2 ? 0.5 : 0;
    const bet = bets[index] ?? blind;
    const out = folded(index);
    return {
      name: index === hero ? "Toi" : seatLabel(position),
      position: index === hero ? position : "",
      stack: depth - bet,
      bet,
      cards: index === hero ? cards : out ? null : "dos",
      folded: out,
      active: index === hero,
      dealer: position === "BTN",
      badge: out ? { label: "Passe", tone: "fold" } : badges[index],
    };
  });
  return {
    seats: [...seats.slice(hero), ...seats.slice(0, hero)],
    pot: seats.reduce((sum, seat) => sum + seat.bet, 0) + ante,
    caption,
  };
}

/** Profondeur représentative d'un tableau. */
export const depthOf = (chart: ChartSpec): number =>
  chart.depth[1] < 1000 ? Math.round((chart.depth[0] + chart.depth[1]) / 2) : chart.game === "cash" ? 100 : 40;

export function chartScene(chart: ChartSpec, cards: readonly [Card, Card]): Scene {
  const players = chart.headsUp ? 2 : chart.game === "spin" ? 3 : Math.max(6, chart.hero + 1, (chart.villain ?? 0) + 1);
  const depth = depthOf(chart);
  const hero = players - 1 - chart.hero;
  const opening = chart.game === "cash" ? 2.5 : chart.game === "mtt" ? 2.2 : 2;
  const bets: Record<number, number> = {};
  const badges: SceneSetup["badges"] = {};
  let villain = -1;
  if (chart.situation === "face-3bet") {
    // Le sur-relanceur est derrière nous s'il a la position, sinon dans les blindes.
    villain = chart.villainInPosition ? Math.min(players - 3, hero + 1) : players - 1;
    if (villain === hero) villain = players - 1;
    bets[hero] = opening;
    bets[villain] = Math.round(opening * (chart.villainInPosition ? 3 : 4.2) * 2) / 2;
    badges[villain] = { label: `Sur-relance ${bb(bets[villain])}`, tone: "raise" };
  } else if (chart.situation !== "ouverture") {
    villain = players - 1 - (chart.villain ?? 1);
    const limped = chart.situation === "face-limp";
    const blindOpen = chart.villain === 1 && !chart.headsUp;
    bets[villain] = limped ? 1 : blindOpen ? 3 : opening;
    badges[villain] = limped ? { label: "Limpe", tone: "call" } : { label: `Relance ${bb(bets[villain])}`, tone: "raise" };
  }
  return build({
    players,
    hero,
    cards,
    depth,
    ante: chart.game === "mtt" ? 1 : 0,
    bets,
    badges,
    folded: (index) => (chart.situation === "face-3bet" ? index !== hero && index !== villain : index < hero && index !== villain),
    caption: `Tapis de ${bb(depth, 0)}${chart.game === "mtt" ? ", ante de 1 bb" : ""}`,
  });
}

export function pushScene(question: PushQuestion): Scene {
  const players = Math.max(question.players, 6);
  const order: readonly Position[] = positionsFor(players);
  const hero = order.indexOf(question.hero);
  const villain = question.villain ? order.indexOf(question.villain) : -1;
  return build({
    players,
    hero,
    cards: question.cards,
    depth: question.depth,
    ante: question.ante * players,
    bets: villain >= 0 ? { [villain]: question.depth } : {},
    badges: villain >= 0 ? { [villain]: { label: `Tapis ${bb(question.depth)}`, tone: "allin" } } : {},
    folded: (index) => index < hero && index !== villain,
    caption: `Tapis de ${bb(question.depth, 0)}${question.ante ? `, antes de ${bb(question.ante, 2)}` : ""}`,
  });
}
