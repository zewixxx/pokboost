/** Situation de « tapis ou passe » : gardée le temps de la visite, et remplie d'avance par la barre Boost. */
import { navigate } from "../../app/router";
import { positionsFor, type Position } from "../../core/hand/positions";
import { createStore } from "../../data/store";

export type Ante = "sans" | "bb" | "joueur";

export interface PushSpot {
  players: number;
  /** Tapis commun, tant qu'on n'a pas choisi de les régler un par un. */
  stack: number;
  stacks: number[] | null;
  ante: Ante;
  payouts: number[] | null;
}

export interface PushView {
  kind: "pousser" | "payer";
  hero: number;
  villain: number;
}

export const pushSpot = createStore<PushSpot>({ players: 6, stack: 10, stacks: null, ante: "bb", payouts: null });
export const pushView = createStore<PushView>({ kind: "pousser", hero: 3, villain: 0 });

/** Nombre de joueurs à la table où ces positions existent toutes. */
export const playersFor = (...positions: (Position | null)[]): number => (positions.every((position) => position === null || positionsFor(6).includes(position)) ? 6 : 9);

export function openPushFold({ stack, hero, villain }: { stack: number; hero: Position | null; villain: Position | null }): void {
  const players = playersFor(hero, villain);
  const order = positionsFor(players);
  pushSpot.set({ players, stack, stacks: null, ante: "bb", payouts: null });
  pushView.set(
    villain
      ? { kind: "payer", hero: order.indexOf(hero ?? "BB"), villain: order.indexOf(villain) }
      : { kind: "pousser", hero: hero ? order.indexOf(hero) : players - 3, villain: 0 },
  );
  navigate("tournoi");
}
