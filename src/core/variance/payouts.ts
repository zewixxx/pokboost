/** Structures de prix types : exactes pour les petites tables, réalistes pour les grands tournois. */

const SMALL: Record<number, number[]> = {
  2: [1],
  3: [1],
  4: [0.65, 0.35],
  5: [0.65, 0.35],
  6: [0.65, 0.35],
  7: [0.5, 0.3, 0.2],
  8: [0.5, 0.3, 0.2],
  9: [0.5, 0.3, 0.2],
  10: [0.5, 0.3, 0.2],
};

/**
 * Parts du prix total pour chaque place payée. Au-delà de dix joueurs : environ 15 % de places
 * payées, un prix minimum proche de 1,6 droit d'entrée et un premier prix d'autant plus gros
 * en proportion que le tournoi est petit.
 */
export function payoutShares(entrants: number, paidShare = 0.15): number[] {
  const players = Math.max(2, Math.round(entrants));
  if (SMALL[players]) return SMALL[players];
  const paid = Math.max(3, Math.round(players * paidShare));
  const minimum = Math.min(1.6, (players / paid) * 0.45);
  let harmonic = 0;
  for (let place = 1; place <= paid; place++) harmonic += 1 / place;
  const scale = (players - minimum * paid) / harmonic;
  return Array.from({ length: paid }, (_, i) => (minimum + scale / (i + 1)) / players);
}
