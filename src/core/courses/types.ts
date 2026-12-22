/** Structure des cours : des blocs simples, rendus par l'interface. `**gras**` est accepté dans les textes. */
export type Block =
  | { kind: "texte"; text: string }
  | { kind: "titre"; text: string }
  | { kind: "liste"; items: string[]; ordered?: boolean }
  | { kind: "astuce"; text: string }
  | { kind: "attention"; text: string }
  | { kind: "formule"; formula: string; example: string }
  | { kind: "tableau"; head: string[]; rows: string[][] }
  | { kind: "cartes"; hand?: string; board?: string; versus?: string; caption: string }
  | { kind: "range"; title: string; notation: string }
  /** Tableau préflop de référence, par identifiant. */
  | { kind: "preflop"; chart: string; title: string };

export interface QuizQuestion {
  question: string;
  choices: string[];
  answer: number;
  why: string;
}

export type LessonLevel = "Débutant" | "Intermédiaire" | "Avancé";

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  /** Ce que l'on saura faire après la leçon. */
  goal: string;
  blocks: Block[];
  /** À retenir : deux à quatre phrases. */
  keep: string[];
  quiz: QuizQuestion[];
  /** Exercice conseillé, sous forme de lien interne. */
  practice?: { to: string; label: string };
}

export interface CourseModule {
  id: string;
  title: string;
  level: LessonLevel;
  description: string;
  lessons: Lesson[];
}
