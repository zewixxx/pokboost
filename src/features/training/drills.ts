/** Catalogue des exercices : textes, thèmes suivis et leçon associée. */
import { Brush, Calculator, Crosshair, Eye, Gauge, Hash, Layers, Repeat, RotateCcw, Scale, Shield, Target, Zap, type LucideIcon } from "lucide-react";
import { CHARTS } from "../../core/preflop/charts";
import type { MathTopic } from "../../core/training/maths";
import type { TrainingMemory } from "../../core/training/memory";

export type DrillId =
  | "preflop" | "tapis" | "repeindre" | "cotes" | "defense" | "bluff" | "outs" | "combos" | "lecture" | "equite" | "river" | "revision" | "erreurs";

export interface DrillInfo {
  id: DrillId;
  title: string;
  text: string;
  icon: LucideIcon;
  group: "Avant le flop" | "Calculer vite" | "Décider après le flop";
  /** Thèmes enregistrés par cet exercice, pour le taux de réussite. */
  topics: readonly string[];
  /** Types de questions tirés par les exercices à choix. */
  questions?: readonly MathTopic[];
  lesson?: { id: string; label: string };
}

export const REVIEW: Omit<DrillInfo, "group"> = {
  id: "revision",
  title: "Révision",
  text: "Les mains que tu as ratées, reposées au bon moment pour les retenir.",
  icon: RotateCcw,
  topics: [],
};

/** Tes propres décisions ratées, tirées de tes mains. */
export const REPLAY: Omit<DrillInfo, "group"> = {
  id: "erreurs",
  title: "Rejouer mes erreurs",
  text: "Tes vraies décisions ratées, sans le verdict. Quelques bons coups se glissent dans la série : à toi de trancher.",
  icon: Repeat,
  topics: ["erreurs"],
};

export const DRILLS: readonly DrillInfo[] = [
  {
    id: "preflop",
    title: "Décisions préflop",
    text: "Ouvrir, défendre, sur-relancer : la bonne action avec chaque main.",
    icon: Target,
    group: "Avant le flop",
    topics: CHARTS.map((chart) => chart.id),
    lesson: { id: "ouvrir", label: "Ouvrir selon sa position" },
  },
  {
    id: "tapis",
    title: "Tapis ou passe",
    text: "Petits tapis : pousser, payer ou passer, corrigé par l'équilibre de Nash.",
    icon: Zap,
    group: "Avant le flop",
    topics: ["tapis-ouvrir", "tapis-payer"],
    lesson: { id: "petit-tapis", label: "Petit tapis : pousser ou passer" },
  },
  {
    id: "repeindre",
    title: "Repeindre un tableau",
    text: "Reconstruis la range de mémoire, puis compare avec la référence.",
    icon: Brush,
    group: "Avant le flop",
    topics: ["repeindre"],
    lesson: { id: "penser-en-ranges", label: "Penser en ranges, pas en mains" },
  },
  {
    id: "cotes",
    title: "Cotes du pot",
    text: "De quelle équité as-tu besoin pour payer cette mise ?",
    icon: Calculator,
    group: "Calculer vite",
    topics: ["cotes"],
    questions: ["cotes"],
    lesson: { id: "cotes-du-pot", label: "Les cotes du pot" },
  },
  {
    id: "outs",
    title: "Outs",
    text: "Compte les cartes qui complètent ton tirage.",
    icon: Crosshair,
    group: "Calculer vite",
    topics: ["outs"],
    questions: ["outs"],
    lesson: { id: "outs", label: "Outs : la règle de 4 et 2" },
  },
  {
    id: "equite",
    title: "Équité au feeling",
    text: "Estime tes chances, puis vérifie. Ton œil devient vite précis.",
    icon: Scale,
    group: "Calculer vite",
    topics: ["equite"],
    lesson: { id: "outs", label: "Outs : la règle de 4 et 2" },
  },
  {
    id: "defense",
    title: "Fréquence de défense",
    text: "Quelle part de ta range continuer face à une mise.",
    icon: Shield,
    group: "Calculer vite",
    topics: ["defense"],
    questions: ["defense"],
    lesson: { id: "frequence-de-defense", label: "La fréquence minimale de défense" },
  },
  {
    id: "bluff",
    title: "Bluff rentable ?",
    text: "Combien de fois l'adversaire doit-il passer ?",
    icon: Gauge,
    group: "Calculer vite",
    topics: ["bluff"],
    questions: ["bluff"],
    lesson: { id: "bluffer", label: "Bluffer avec méthode" },
  },
  {
    id: "combos",
    title: "Combinaisons",
    text: "Combien de façons d'avoir cette main, selon les cartes visibles.",
    icon: Hash,
    group: "Calculer vite",
    topics: ["combos"],
    questions: ["combos"],
    lesson: { id: "combinatoire", label: "Compter les combinaisons, utiliser les bloqueurs" },
  },
  {
    id: "lecture",
    title: "Lire le board",
    text: "Reconnaître sa main, le gagnant et la meilleure main possible.",
    icon: Eye,
    group: "Décider après le flop",
    topics: ["lecture", "gagnant", "nuts"],
    questions: ["lecture", "gagnant", "nuts"],
    lesson: { id: "regles", label: "Le déroulement d'une main" },
  },
  {
    id: "river",
    title: "Décisions à la river",
    text: "De vraies situations de river, corrigées par le solveur intégré.",
    icon: Layers,
    group: "Décider après le flop",
    topics: ["river"],
    lesson: { id: "jouer-la-river", label: "La river : valeur, bluff ou abattage" },
  },
];

export const drillById = (id: string): DrillInfo | undefined => DRILLS.find((drill) => drill.id === id);

/** Réponses données et réussies pour un exercice. */
export function drillScore(memory: TrainingMemory, topics: readonly string[]): { seen: number; good: number } {
  let seen = 0;
  let good = 0;
  for (const topic of topics) {
    seen += memory.topics[topic]?.seen ?? 0;
    good += memory.topics[topic]?.good ?? 0;
  }
  return { seen, good };
}
