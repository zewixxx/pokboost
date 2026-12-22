/** Noms de positions selon le nombre de joueurs, dans l'ordre de parole préflop. */
export const POSITIONS = [
  "UTG",
  "UTG+1",
  "UTG+2",
  "MP",
  "LJ",
  "HJ",
  "CO",
  "BTN",
  "SB",
  "BB",
] as const;
export type Position = (typeof POSITIONS)[number];

const BY_COUNT: Record<number, Position[]> = {
  2: ["BTN", "BB"],
  3: ["BTN", "SB", "BB"],
  4: ["CO", "BTN", "SB", "BB"],
  5: ["HJ", "CO", "BTN", "SB", "BB"],
  6: ["UTG", "HJ", "CO", "BTN", "SB", "BB"],
  7: ["UTG", "LJ", "HJ", "CO", "BTN", "SB", "BB"],
  8: ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"],
  9: ["UTG", "UTG+1", "MP", "LJ", "HJ", "CO", "BTN", "SB", "BB"],
  10: ["UTG", "UTG+1", "UTG+2", "MP", "LJ", "HJ", "CO", "BTN", "SB", "BB"],
};

/** Positions dans l'ordre de parole préflop. En duel, le bouton paie la petite blinde. */
export const positionsFor = (players: number): readonly Position[] =>
  BY_COUNT[Math.max(2, Math.min(10, players))];

export const POSITION_LABEL: Record<Position, string> = {
  UTG: "Premier de parole",
  "UTG+1": "Deuxième de parole",
  "UTG+2": "Troisième de parole",
  MP: "Milieu de parole",
  LJ: "Lojack",
  HJ: "Hijack",
  CO: "Cutoff",
  BTN: "Bouton",
  SB: "Petite blinde",
  BB: "Grosse blinde",
};

/**
 * Nombre de joueurs encore à parler derrière cette position au premier tour.
 * C'est ce qui détermine vraiment une range d'ouverture, quelle que soit la taille de table.
 */
export function playersBehind(position: Position, players: number): number {
  const order = positionsFor(players);
  const index = order.indexOf(position);
  return index < 0 ? players - 1 : players - 1 - index;
}

/** Rang de parole après le flop : le plus petit parle en premier. */
export function postflopOrder(position: Position, players: number): number {
  if (players === 2) return position === "BB" ? 0 : 1;
  if (position === "SB") return 0;
  if (position === "BB") return 1;
  return 2 + positionsFor(players).indexOf(position);
}

/** Vrai si `a` parle après `b` après le flop (a « est en position »). */
export const hasPosition = (a: Position, b: Position, players: number): boolean =>
  postflopOrder(a, players) > postflopOrder(b, players);
