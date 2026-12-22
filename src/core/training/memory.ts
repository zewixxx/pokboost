/**
 * Mémoire de l'entraînement : répétition espacée, réussite par thème, série de jours.
 * Une question ratée revient vite, une question réussie s'éloigne de plus en plus.
 */
import { pickWeighted, type Rng } from "../rng";

export interface MemoryItem {
  /** 0 = à revoir tout de suite, 5 = acquis. */
  box: number;
  /** Prochaine révision (ms). */
  due: number;
  seen: number;
  good: number;
}

export interface TopicScore {
  seen: number;
  good: number;
}

export interface TrainingMemory {
  items: Record<string, MemoryItem>;
  /** Réussite par thème : tableau préflop, type de question… */
  topics: Record<string, TopicScore>;
  /** Questions répondues et réussies par jour (AAAA-MM-JJ). */
  days: Record<string, { answers: number; good: number; lessons: number; hands: number; /** Erreurs rejouées. */ mistakes?: number }>;
  /** Leçons terminées : note du quiz sur 100 et date. */
  lessons: Record<string, { score: number; at: string }>;
}

/** Début des clés des erreurs rejouées (`mistakes.ts`) : elles ont leur propre exercice, à part des questions préflop. */
export const MISTAKE_PREFIX = "erreur:";

export const emptyMemory = (): TrainingMemory => ({ items: {}, topics: {}, days: {}, lessons: {} });

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const DELAYS = [2 * MINUTE, 20 * MINUTE, DAY, 3 * DAY, 8 * DAY, 21 * DAY];

export function review(item: MemoryItem | undefined, good: boolean, now: number): MemoryItem {
  const box = good ? Math.min(5, (item?.box ?? 1) + 1) : 0;
  return { box, due: now + DELAYS[box], seen: (item?.seen ?? 0) + 1, good: (item?.good ?? 0) + (good ? 1 : 0) };
}

const emptyDay = (): TrainingMemory["days"][string] => ({ answers: 0, good: 0, lessons: 0, hands: 0 });

/** Enregistre une réponse. `item` : question précise à faire revenir ; `topic` : thème pour les scores. */
export function recordAnswer(
  memory: TrainingMemory,
  { item, topic, good, now, day }: { item?: string; topic: string; good: boolean; now: number; day: string },
): TrainingMemory {
  const score = memory.topics[topic] ?? { seen: 0, good: 0 };
  const today = memory.days[day] ?? emptyDay();
  return {
    ...memory,
    items: item ? { ...memory.items, [item]: review(memory.items[item], good, now) } : memory.items,
    topics: { ...memory.topics, [topic]: { seen: score.seen + 1, good: score.good + (good ? 1 : 0) } },
    days: {
      ...memory.days,
      [day]: {
        ...today,
        answers: today.answers + 1,
        good: today.good + (good ? 1 : 0),
        ...(item?.startsWith(MISTAKE_PREFIX) ? { mistakes: (today.mistakes ?? 0) + 1 } : {}),
      },
    },
  };
}

export function recordLesson(memory: TrainingMemory, id: string, score: number, at: string, day: string): TrainingMemory {
  const today = memory.days[day] ?? emptyDay();
  const first = !memory.lessons[id];
  return {
    ...memory,
    lessons: { ...memory.lessons, [id]: { score: Math.max(score, memory.lessons[id]?.score ?? 0), at } },
    days: { ...memory.days, [day]: { ...today, lessons: today.lessons + (first ? 1 : 0) } },
  };
}

export function recordHands(memory: TrainingMemory, count: number, day: string): TrainingMemory {
  const today = memory.days[day] ?? emptyDay();
  return { ...memory, days: { ...memory.days, [day]: { ...today, hands: today.hands + count } } };
}

const richest = <T>(a: Record<string, T>, b: Record<string, T>, weight: (value: T) => number): Record<string, T> => {
  const out = { ...a };
  for (const [key, value] of Object.entries(b)) if (!out[key] || weight(value) > weight(out[key])) out[key] = value;
  return out;
};

/** Réunit deux mémoires (deux appareils, une sauvegarde) sans rien compter deux fois : le parcours le plus avancé l'emporte. */
export const mergeMemory = (a: TrainingMemory, b: TrainingMemory): TrainingMemory => ({
  items: richest(a.items, b.items, (item) => item.seen),
  topics: richest(a.topics, b.topics, (topic) => topic.seen),
  days: richest(a.days, b.days, (day) => day.answers + day.lessons * 10 + day.hands),
  lessons: richest(a.lessons, b.lessons, (lesson) => lesson.score),
});

/** Effort du jour, en points : une réponse vaut 1, une leçon 10, une main jouée 0,5. */
export const dayPoints = (day?: { answers: number; lessons: number; hands: number }): number =>
  day ? Math.round(day.answers + day.lessons * 10 + day.hands * 0.5) : 0;

/** Jours consécutifs où l'objectif a été atteint, en comptant aujourd'hui s'il l'est déjà. */
export function streak(memory: TrainingMemory, today: Date, goal: number): number {
  const key = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let count = 0;
  if (dayPoints(memory.days[key(cursor)]) >= goal) count++;
  for (;;) {
    cursor.setDate(cursor.getDate() - 1);
    if (dayPoints(memory.days[key(cursor)]) < goal) return count;
    count++;
  }
}

export const totalPoints = (memory: TrainingMemory): number =>
  Object.values(memory.days).reduce((sum, day) => sum + dayPoints(day), 0);

/** Choisit un élément : une révision due une fois sur deux, sinon un nouveau tirage pondéré. */
export function chooseItem<T>(
  rng: Rng,
  candidates: readonly T[],
  options: { key: (item: T) => string; weight: (item: T) => number; memory: TrainingMemory; now: number; avoid?: string },
): T {
  const { key, weight, memory, now, avoid } = options;
  const due = candidates.filter((item) => {
    const entry = memory.items[key(item)];
    return entry && entry.box < 5 && entry.due <= now && key(item) !== avoid;
  });
  if (due.length && rng() < 0.5) {
    // Les plus fragiles d'abord.
    const index = pickWeighted(rng, due.map((item) => 1 / (1 + memory.items[key(item)].box)));
    return due[index];
  }
  const weights = candidates.map((item) => {
    if (key(item) === avoid) return 0;
    const entry = memory.items[key(item)];
    // Ce qui est acquis revient rarement.
    return weight(item) * (entry && entry.due > now ? 0.25 : 1);
  });
  const index = pickWeighted(rng, weights);
  return candidates[Math.max(0, index)];
}
