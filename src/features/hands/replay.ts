/** Rejeu d'une main : ce qu'il faut afficher à chaque étape. */
import { cardsToString } from "../../core/cards";
import type { Frame } from "../../core/hand/state";
import { BOARD_SIZE, FORMAT_LABEL, STREET_LABEL, STREETS, type Hand, type HandAction } from "../../core/hand/types";
import { bb, money } from "../../ui/format";
import { actionBadge } from "../../ui/poker/labels";
import type { SeatView } from "../../ui/poker/TableScene";

/** Joueurs à la table, héros en bas, tels qu'ils sont à l'étape `index`. */
export function seatsAt(hand: Hand, frames: readonly Frame[], index: number, reveal: boolean): SeatView[] {
  const { state, kind } = frames[index];
  const end = kind === "end";
  const last = new Map<number, HandAction>();
  for (let i = index; i >= 0; i--) {
    const frame = frames[i];
    if (frame.kind === "deal") break;
    if (frame.kind !== "action") continue;
    const action = hand.actions[frame.actionIndex];
    if (!last.has(action.player)) last.set(action.player, action);
  }
  const next = frames[index + 1];
  const toAct = next?.kind === "action" ? hand.actions[next.actionIndex].player : -1;
  const count = hand.players.length;
  const bottom = Math.max(0, hand.hero);
  return Array.from({ length: count }, (_, k) => {
    const i = (bottom + k) % count;
    const player = hand.players[i];
    const action = last.get(i);
    const won = end && hand.collected[i] > 0.005;
    const known = player.cards !== null && (i === hand.hero || end || reveal);
    const badge = won
      ? { label: `Gagne ${bb(hand.collected[i])}`, tone: "win" as const }
      : action
        ? actionBadge(action.type, action.to, action.allIn)
        : state.allIn[i]
          ? { label: "Tapis", tone: "allin" as const }
          : undefined;
    return {
      name: player.name,
      position: player.position,
      stack: end ? player.stack + hand.net[i] : state.stacks[i],
      bet: state.bets[i],
      cards: known ? player.cards : state.folded[i] ? null : "dos",
      folded: state.folded[i],
      active: toAct === i,
      dealer: i === hand.button,
      badge,
      ...(player.bounty ? { bounty: money(player.bounty, hand.prizeCurrency) } : {}),
    };
  });
}

const VERB = { fold: "passe", check: "checke", call: "suit", bet: "mise", raise: "relance à" } as const;
const YOUR_VERB = { fold: "passes", check: "checkes", call: "suis", bet: "mises", raise: "relances à" } as const;

/** « relance à 2,5 bb » ; avec `you`, à la deuxième personne : « relances à 2,5 bb ». */
export function actionText(action: HandAction, you = false): string {
  const verb = (you ? YOUR_VERB : VERB)[action.type];
  if (action.type === "fold" || action.type === "check") return verb;
  return `${verb} ${bb(action.type === "call" ? action.amount : action.to)}${action.allIn ? " (tapis)" : ""}`;
}

/** Main en texte brut, à coller sur un forum ou à envoyer à un ami. Les pseudos sont remplacés par les positions. */
export function handToText(hand: Hand): string {
  const name = (i: number) => (i === hand.hero ? `Héros (${hand.players[i].position})` : hand.players[i].position);
  const lines = [
    `${FORMAT_LABEL[hand.format]}, ${hand.players.length} joueurs${hand.ante ? `, ante ${bb(hand.ante, 2)}` : ""}`,
    ...hand.players.map((player, i) => `${name(i)} : ${bb(player.stack)}`),
    "",
  ];
  const cards = hand.players[hand.hero]?.cards;
  if (cards) lines.push(`Main : ${cardsToString(cards)}`);
  let pot = hand.posts.reduce((sum, post) => sum + post.amount, 0);
  for (const street of STREETS) {
    if (hand.board.length < BOARD_SIZE[street]) break;
    const actions = hand.actions.filter((action) => action.street === street);
    const board = cardsToString(hand.board.slice(0, BOARD_SIZE[street]));
    const head = street === "preflop" ? "Préflop" : `${STREET_LABEL[street]} (${bb(pot)}) ${board}`;
    lines.push(`${head} : ${actions.length ? actions.map((action) => `${name(action.player)} ${actionText(action)}`).join(", ") : "aucune action"}`);
    pot += actions.reduce((sum, action) => sum + action.amount, 0);
  }
  if (hand.hero >= 0) lines.push("", `Résultat du héros : ${hand.net[hand.hero] > 0 ? "+" : ""}${bb(hand.net[hand.hero])}`);
  return lines.join("\n");
}
