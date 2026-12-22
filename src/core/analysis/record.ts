/** Ce que l'on garde d'une analyse pour les listes et les statistiques : une ligne par décision. */
import type { Hand } from "../hand/types";
import type { DecisionSummary } from "./leaks";
import { ANALYSIS_VERSION, type HandAnalysis, type Quality } from "./types";

export interface DecisionRecord {
  handId: string;
  version: number;
  worst: Quality;
  evLoss: number;
  decisions: DecisionSummary[];
}

export interface FinishedAnalysis {
  hand: Hand;
  analysis: HandAnalysis | null;
}

export function recordOf({ hand, analysis }: FinishedAnalysis): DecisionRecord {
  return {
    handId: hand.id,
    version: ANALYSIS_VERSION,
    worst: analysis?.worst ?? "non-evalue",
    evLoss: analysis?.evLoss ?? 0,
    decisions: (analysis?.decisions ?? []).map((review) => ({
      handId: hand.id,
      sessionId: hand.sessionId,
      playedAt: hand.playedAt,
      street: review.street,
      position: hand.players[hand.hero].position,
      quality: review.quality,
      kind: review.kind,
      evLoss: review.evLoss,
      solid: review.method !== "estimation",
      action: hand.actions[review.actionIndex].type,
      // Avant le flop, payer la grosse blinde n'est pas « faire face à une mise » : il faut une vraie relance.
      facingBet: review.street === "preflop" ? hand.actions.slice(0, review.actionIndex).some((action) => action.type === "raise") : review.toCall > 0,
    })),
  };
}
