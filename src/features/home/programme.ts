/** Programme du jour : trois étapes courtes, choisies selon le niveau, les révisions dues et les fuites. */
import { LESSONS, MODULES, type Lesson } from "../../core/courses";
import { MISTAKE_PREFIX, type TrainingMemory } from "../../core/training/memory";
import type { MainGame, PlayerLevel, Settings } from "../../data/settings";

export interface Step {
  id: "echauffement" | "lecon" | "pratique";
  title: string;
  text: string;
  to: string;
  minutes: number;
  done: boolean;
}

const START: Record<PlayerLevel, string> = { debutant: "fondations", intermediaire: "preflop", avance: "adversaires" };

/** Première leçon non terminée, en commençant par le module adapté au niveau. */
export function suggestedLesson(memory: TrainingMemory, level: PlayerLevel, game: MainGame): Lesson | undefined {
  const start = MODULES.findIndex((module) => module.id === START[level]);
  const order = [...MODULES.slice(start), ...MODULES.slice(0, start)];
  // Les leçons de tournoi attendent leur tour pour un joueur de cash game.
  const ranked = game === "cash" ? order.filter((module) => module.id !== "tournois").concat(order.filter((module) => module.id === "tournois")) : order;
  return ranked.flatMap((module) => module.lessons).find((lesson) => !memory.lessons[lesson.id]);
}

/** Questions d'entraînement à revoir ; les erreurs rejouées ont leur propre compte (`countMistakes`). */
export const dueReviews = (memory: TrainingMemory, now: number): number =>
  Object.entries(memory.items).filter(([key, item]) => !key.startsWith(MISTAKE_PREFIX) && item.due <= now && item.box < 5 && item.good < item.seen).length;

/** À partir de trois erreurs, l'exercice vaut mieux que la relecture d'une seule main. */
const ENOUGH_MISTAKES = 3;
const ENOUGH_ANSWERS = 10;
const ENOUGH_HANDS = 20;

type Day = TrainingMemory["days"][string];

/** Les trois étapes du jour, faites ou non : échauffement, leçon, pratique. */
export const stepsDone = (day: Day | undefined): [boolean, boolean, boolean] =>
  day ? [day.answers >= ENOUGH_ANSWERS, day.lessons >= 1, day.hands >= ENOUGH_HANDS || (day.mistakes ?? 0) >= ENOUGH_MISTAKES] : [false, false, false];

function practice({ worstHand, mistakes }: Pick<ProgrammeInput, "worstHand" | "mistakes">, replayed: number, done: boolean): Step {
  // Une fois faite, l'étape reste affichée, même s'il n'y a plus d'erreur à rejouer.
  if (Math.max(mistakes, replayed) >= ENOUGH_MISTAKES)
    return { id: "pratique", title: "Rejouer tes erreurs", text: "Tes vraies situations ratées, sans la réponse.", to: "entrainement/erreurs", minutes: 5, done };
  if (worstHand)
    return { id: "pratique", title: "Revoir ta main la plus coûteuse", text: "Comprendre une grosse erreur vaut mieux que jouer cent mains de plus.", to: `mains/${worstHand}`, minutes: 5, done };
  return { id: "pratique", title: `Jouer ${ENOUGH_HANDS} mains commentées`, text: "À la table d'entraînement, avec le coach.", to: "jouer", minutes: 12, done };
}

const WARMUP: Record<MainGame, { title: string; to: string }> = {
  cash: { title: "10 mains préflop", to: "entrainement/preflop" },
  mtt: { title: "10 décisions de petit tapis", to: "entrainement/tapis" },
  spin: { title: "10 décisions de petit tapis", to: "entrainement/tapis" },
};

export interface ProgrammeInput {
  memory: TrainingMemory;
  settings: Settings;
  today: string;
  now: number;
  /** Main la plus coûteuse encore jamais relue. */
  worstHand: string | null;
  /** Erreurs à rejouer maintenant : dues ou jamais rejouées. */
  mistakes: number;
}

export function programme({ memory, settings, today, now, worstHand, mistakes }: ProgrammeInput): Step[] {
  const day = memory.days[today];
  const [warm, learned, practiced] = stepsDone(day);
  const due = dueReviews(memory, now);
  const lesson = suggestedLesson(memory, settings.level, settings.game);
  const warmup = due >= 5 ? { title: `${Math.min(due, 20)} questions à revoir`, to: "entrainement/revision" } : WARMUP[settings.game];
  return [
    {
      id: "echauffement",
      title: warmup.title,
      text: due >= 5 ? "Celles que tu as ratées récemment, au bon moment pour les retenir." : "Pour te mettre en route avant de jouer.",
      to: warmup.to,
      minutes: 4,
      done: warm,
    },
    lesson
      ? { id: "lecon", title: lesson.title, text: lesson.goal, to: `cours/${lesson.id}`, minutes: lesson.minutes, done: learned }
      : { id: "lecon", title: "Relire une leçon", text: `Tu as terminé les ${LESSONS.length} leçons. Reprends celle qui te résiste.`, to: "cours", minutes: 6, done: learned },
    practice({ worstHand, mistakes }, day?.mistakes ?? 0, practiced),
  ];
}
