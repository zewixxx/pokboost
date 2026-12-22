import type { ActionType, Street } from "../hand/types";
import type { VillainProfile } from "./model";

/** Change dès que le moteur change : les mains déjà analysées seront recalculées. */
export const ANALYSIS_VERSION = 6;

export type Quality = "bon" | "correct" | "erreur" | "grosse-erreur" | "non-evalue";

export const QUALITY_LABEL: Record<Quality, string> = {
  bon: "Bon coup",
  correct: "Acceptable",
  erreur: "Erreur",
  "grosse-erreur": "Grosse erreur",
  "non-evalue": "Non évalué",
};

/** D'où vient le verdict : du plus sûr au plus approximatif. */
export type Method = "calcul" | "nash" | "solveur" | "tableau" | "estimation";

export const METHOD_LABEL: Record<Method, string> = {
  calcul: "Calcul exact contre une range estimée",
  nash: "Équilibre tapis ou passe",
  solveur: "Solveur, ranges estimées",
  tableau: "Tableau de référence",
  estimation: "Estimation",
};

export type Confidence = "haute" | "moyenne" | "faible";

export type MistakeKind =
  | "fold-trop-serre"
  | "entree-trop-large"
  | "call-trop-large"
  | "trop-passif"
  | "mise-manquee"
  | "bluff-de-trop"
  | "taille"
  | "ordre";

export const MISTAKE_LABEL: Record<MistakeKind, string> = {
  "fold-trop-serre": "Abandon trop rapide",
  "entree-trop-large": "Main trop faible pour entrer",
  "call-trop-large": "Paiement trop large",
  "trop-passif": "Trop passif",
  "mise-manquee": "Mise oubliée",
  "bluff-de-trop": "Mise ou bluff de trop",
  taille: "Mauvaise taille de mise",
  ordre: "Mauvaise option",
};

export interface ReviewOption {
  type: ActionType;
  /** Total engagé sur la rue après l'action (bb) ; absent pour check et fold. */
  to?: number;
  /** EV en bb depuis cette décision ; absente quand seul un tableau de fréquences existe. */
  ev?: number;
  /** Fréquence conseillée, de 0 à 1. */
  frequency?: number;
  played: boolean;
  allIn?: boolean;
}

export interface DecisionReview {
  actionIndex: number;
  street: Street;
  quality: Quality;
  method: Method;
  confidence: Confidence;
  kind: MistakeKind | null;
  /** Perte estimée par rapport à la meilleure option (bb). */
  evLoss: number;
  headline: string;
  detail: string;
  options: ReviewOption[];
  pot: number;
  toCall: number;
  /** Tapis effectif au moment de la décision. */
  stack: number;
  equity?: number;
  potOdds?: number;
  /** Adversaire principal et sa range estimée (169 poids, arrondis). */
  villain?: number;
  villainRange?: number[];
  /** Nos propres mains possibles vues de l'adversaire. */
  heroRange?: number[];
  /** Préflop : notre main est-elle dans la range conseillée ? */
  rangeTag?: "dans" | "mixte" | "hors";
  chartId?: string;
  /** Adversaires encore en jeu. */
  opponents: number;
}

export interface HandAnalysis {
  handId: string;
  version: number;
  profile: VillainProfile;
  decisions: DecisionReview[];
  evLoss: number;
  worst: Quality;
}

const ORDER: Quality[] = ["non-evalue", "bon", "correct", "erreur", "grosse-erreur"];
export const worstQuality = (decisions: readonly DecisionReview[]): Quality =>
  decisions.reduce<Quality>(
    (worst, decision) => (ORDER.indexOf(decision.quality) > ORDER.indexOf(worst) ? decision.quality : worst),
    "non-evalue",
  );

export const isMistake = (quality: Quality): boolean => quality === "erreur" || quality === "grosse-erreur";

/** Classe une perte d'EV : on la compare à la fois à la blinde et au pot joué. */
export function qualityOf(evLoss: number, pot: number): Quality {
  const share = evLoss / Math.max(1, pot);
  if (evLoss < 0.12 || share < 0.015) return "bon";
  if (evLoss < 0.45 || share < 0.045) return "correct";
  if (evLoss >= 2 && share >= 0.12) return "grosse-erreur";
  return "erreur";
}
