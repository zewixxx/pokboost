/**
 * Fuites : erreurs qui se répètent, regroupées par type, rue et zone de la table.
 *
 * Une erreur isolée n'est pas une fuite. On mesure donc la fréquence sur les occasions comparables,
 * la répétition d'une session à l'autre, et l'évolution entre les mains anciennes et récentes.
 */
import type { Street } from "../hand/types";
import type { Position } from "../hand/positions";
import { MISTAKE_LABEL, type MistakeKind, type Quality } from "./types";

export type Zone = "debut" | "fin" | "blindes";

export const zoneOf = (position: Position): Zone =>
  position === "SB" || position === "BB" ? "blindes" : position === "CO" || position === "BTN" ? "fin" : "debut";

export const ZONE_LABEL: Record<Zone, string> = {
  debut: "en début de parole",
  fin: "au cutoff et au bouton",
  blindes: "dans les blindes",
};

/** Résumé d'une décision, seule partie de l'analyse nécessaire aux statistiques. */
export interface DecisionSummary {
  handId: string;
  sessionId: string;
  playedAt: string;
  street: Street;
  position: Position;
  quality: Quality;
  kind: MistakeKind | null;
  evLoss: number;
  /** Vrai si le verdict vient d'un calcul ou d'un solveur, pas d'une simple estimation. */
  solid: boolean;
  /** L'action était un abandon, un suivi, un check ou une mise : sert à compter les occasions. */
  action: "fold" | "check" | "call" | "bet" | "raise";
  facingBet: boolean;
}

export type Trend = "progres" | "stable" | "recul" | "inconnue";
export type LeakNature = "structurelle" | "a-confirmer" | "ponctuelle";

export interface Leak {
  id: string;
  kind: MistakeKind;
  street: Street;
  zone: Zone;
  title: string;
  /** Coût moyen, en bb pour 100 mains jouées. */
  cost: number;
  totalLoss: number;
  count: number;
  /** Décisions du même genre (même rue, même zone, même situation). */
  opportunities: number;
  rate: number;
  sessions: number;
  nature: LeakNature;
  trend: Trend;
  /** Taux d'erreur avant et après la coupure entre mains anciennes et récentes. */
  before: number | null;
  after: number | null;
  handIds: string[];
  advice: string;
  plan: LeakPlan;
}

export interface LeakPlan {
  /** Cours à relire et exercice à refaire, sous forme de liens internes. */
  lesson: { id: string; label: string };
  drill: { id: string; label: string };
  steps: string[];
}

const ADVICE: Record<MistakeKind, string> = {
  "fold-trop-serre":
    "Tu abandonnes des mains qui avaient assez d'équité pour continuer. Avant de passer, compare toujours ton équité au prix demandé.",
  "entree-trop-large":
    "Tu entres avec des mains trop faibles pour ta position. Plus il reste de joueurs derrière toi, plus il faut être sélectif.",
  "call-trop-large":
    "Tu paies sans avoir l'équité nécessaire. Demande-toi quelles mains plus faibles que la tienne miseraient ainsi.",
  "trop-passif":
    "Tu suis alors qu'une relance rapporte plus : pour la valeur, ou pour prendre le pot tout de suite.",
  "mise-manquee":
    "Tu checkes des mains qui gagnent plus en misant. Cherche les mains plus faibles qui peuvent te payer.",
  "bluff-de-trop":
    "Tu mises sans raison claire : peu de mains meilleures se couchent, et peu de moins bonnes te paient.",
  taille: "La taille de tes mises ne correspond pas à ton objectif : petite pour miser souvent, grosse avec une range polarisée.",
  ordre: "Tu choisis une option correcte, mais pas la meilleure. Compare toujours les trois possibilités avant d'agir.",
};

const PREFLOP_SIZE = "Tes relances avant le flop sont trop grosses ou trop petites. Garde une taille fixe : 2 à 3 blindes pour ouvrir, 3 à 4 fois la relance pour sur-relancer.";

/** Leçon et exercices pour corriger ce genre d'erreur. */
export const planFor = (kind: MistakeKind, street: Street, facingBet: boolean): LeakPlan => {
  if (street === "preflop") {
    const lesson =
      kind === "fold-trop-serre"
        ? { id: "defendre-sa-blinde", label: "Défendre sa grosse blinde" }
        : kind === "trop-passif"
          ? { id: "sur-relancer", label: "Sur-relancer : pourquoi et avec quoi" }
          : { id: "ouvrir", label: "Ouvrir selon sa position" };
    return {
      lesson,
      drill: { id: "preflop", label: "Entraînement préflop" },
      steps: [
        `Relis la leçon « ${lesson.label} » (5 min).`,
        "Fais 30 décisions dans l'entraînement préflop, trois jours de suite.",
        "Joue une session en regardant ton tableau avant chaque doute, puis réimporte tes mains.",
      ],
    };
  }
  if (facingBet) {
    const lesson =
      kind === "fold-trop-serre"
        ? { id: "frequence-de-defense", label: "La fréquence minimale de défense" }
        : { id: "cotes-du-pot", label: "Les cotes du pot" };
    return {
      lesson,
      drill: { id: "cotes", label: "Exercice sur les cotes et les outs" },
      steps: [
        `Relis la leçon « ${lesson.label} » (5 min).`,
        "Fais 20 questions de l'exercice sur les cotes.",
        "À la table, annonce-toi le prix et ton équité avant chaque paiement.",
      ],
    };
  }
  const lesson =
    street === "river"
      ? { id: "jouer-la-river", label: "Jouer la river" }
      : { id: "pourquoi-miser", label: "Pourquoi miser ?" };
  return {
    lesson,
    drill: street === "river" ? { id: "river", label: "Décisions river corrigées par le solveur" } : { id: "equite", label: "Équité au feeling" },
    steps: [
      `Relis la leçon « ${lesson.label} » (5 min).`,
      "Fais 15 questions de l'exercice conseillé.",
      "Avant chaque mise, nomme trois mains moins bonnes qui paient, ou trois meilleures qui se couchent.",
    ],
  };
};

const sameSituation = (a: DecisionSummary, street: Street, zone: Zone, facingBet: boolean): boolean =>
  a.street === street && zoneOf(a.position) === zone && a.facingBet === facingBet;

const momentOf = (street: Street, facingBet: boolean): string => {
  if (street === "preflop") return facingBet ? "face à une relance" : "à l'ouverture";
  return street === "flop" ? "au flop" : street === "turn" ? "à la turn" : "à la river";
};

const isError = (decision: DecisionSummary): boolean => decision.quality === "erreur" || decision.quality === "grosse-erreur";

/** Fuite à laquelle se rattache une erreur ; `null` pour une décision sans faute. */
export const leakIdOf = (decision: DecisionSummary): string | null =>
  isError(decision) && decision.kind ? [decision.kind, decision.street, zoneOf(decision.position), decision.facingBet ? 1 : 0].join("-") : null;

/** Nom d'une fuite, d'après l'une de ses erreurs. */
export const leakTitle = ({ kind, street, position, facingBet }: DecisionSummary): string =>
  kind ? `${MISTAKE_LABEL[kind]} ${momentOf(street, facingBet)}, ${ZONE_LABEL[zoneOf(position)]}` : "";

export function findLeaks(decisions: readonly DecisionSummary[], hands: number): Leak[] {
  if (!hands) return [];
  const sorted = [...decisions].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const groups = new Map<string, DecisionSummary[]>();
  for (const decision of sorted) {
    const id = leakIdOf(decision);
    if (!id) continue;
    const list = groups.get(id);
    if (list) list.push(decision);
    else groups.set(id, [decision]);
  }

  const leaks: Leak[] = [];
  for (const [id, errors] of groups) {
    const { street, facingBet, position } = errors[0];
    const kind = errors[0].kind!;
    const zone = zoneOf(position);
    const similar = sorted.filter((decision) => sameSituation(decision, street, zone, facingBet));
    const totalLoss = errors.reduce((sum, decision) => sum + decision.evLoss, 0);
    const sessions = new Set(errors.map((decision) => decision.sessionId)).size;
    const rate = errors.length / Math.max(1, similar.length);

    // Évolution : on coupe les occasions comparables en deux moitiés.
    let before: number | null = null;
    let after: number | null = null;
    let trend: Trend = "inconnue";
    if (similar.length >= 24 && errors.length >= 4) {
      const middle = Math.floor(similar.length / 2);
      const failed = (list: DecisionSummary[]) => list.filter((d) => isError(d) && d.kind === kind).length / list.length;
      before = failed(similar.slice(0, middle));
      after = failed(similar.slice(middle));
      const change = after - before;
      const noise = Math.max(0.03, Math.sqrt((rate * (1 - rate) * 2) / middle));
      trend = change < -noise ? "progres" : change > noise ? "recul" : "stable";
    }
    const nature: LeakNature =
      errors.length >= 5 && sessions >= 3 ? "structurelle" : errors.length >= 3 && (sessions >= 2 || errors.length >= 4) ? "a-confirmer" : "ponctuelle";

    leaks.push({
      id,
      kind,
      street,
      zone,
      title: leakTitle(errors[0]),
      cost: (totalLoss / hands) * 100,
      totalLoss,
      count: errors.length,
      opportunities: similar.length,
      rate,
      sessions,
      nature,
      trend,
      before,
      after,
      handIds: [...new Set([...errors].sort((a, b) => b.evLoss - a.evLoss).map((decision) => decision.handId))],
      advice: street === "preflop" && kind === "taille" ? PREFLOP_SIZE : ADVICE[kind],
      plan: planFor(kind, street, facingBet),
    });
  }
  // Une fuite confirmée passe avant une erreur isolée de même coût.
  const weight: Record<LeakNature, number> = { structurelle: 1, "a-confirmer": 0.6, ponctuelle: 0.25 };
  return leaks.sort((a, b) => b.cost * weight[b.nature] - a.cost * weight[a.nature]);
}

/** Note de qualité de décision sur 100 : 100 = aucune perte, 0 = 1 bb perdue par décision non triviale. */
export function decisionScore(decisions: readonly DecisionSummary[]): number | null {
  const rated = decisions.filter((decision) => decision.quality !== "non-evalue");
  if (rated.length < 10) return null;
  const good = rated.filter((decision) => !isError(decision)).length / rated.length;
  const loss = rated.reduce((sum, decision) => sum + decision.evLoss, 0) / rated.length;
  // La part de bonnes décisions compte autant que leur coût moyen.
  return Math.round(100 * (0.5 * Math.max(0, (good - 0.6) / 0.4) + 0.5 * Math.max(0, 1 - loss / 0.6)));
}
