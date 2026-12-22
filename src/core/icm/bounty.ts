/** Tournois à primes (KO, PKO) : ce que vaut une prime, traduite en jetons puis en équité. */

export interface BountyInput {
  /** Prime affichée sur la tête de l'adversaire, en devise. */
  bounty: number;
  /** Part de la prime touchée immédiatement (0,5 en KO progressif, 1 en KO classique). */
  immediateShare: number;
  /** Part du droit d'entrée qui alimente les prix classiques, en devise. */
  prizePart: number;
  startingStack: number;
  /**
   * Valeur accordée à la moitié qui grossit notre propre prime (0 à 1).
   * On ne la touche qu'en gagnant le tournoi : 0,3 à 0,5 est raisonnable.
   */
  ownBountyValue?: number;
}

/** Valeur de la prime en jetons : tant de jetons qu'il faudrait gagner pour la même somme. */
export function bountyInChips({
  bounty,
  immediateShare,
  prizePart,
  startingStack,
  ownBountyValue = 0.4,
}: BountyInput): number {
  if (!(prizePart > 0)) return 0;
  const value = bounty * (immediateShare + (1 - immediateShare) * ownBountyValue);
  return (value / prizePart) * startingStack;
}

/** Équité minimale pour payer, avec et sans la prime. La prime ne compte que si l'on couvre l'adversaire. */
export function requiredEquity(call: number, pot: number, bountyChips = 0): { without: number; with: number } {
  return {
    without: call / (pot + call),
    with: call / (pot + call + bountyChips),
  };
}
