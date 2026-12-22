import { ADVERSAIRES } from "./adversaires";
import { CARRIERE } from "./carriere";
import { FONDATIONS } from "./fondations";
import { MATHS } from "./maths";
import { POSTFLOP } from "./postflop";
import { PREFLOP } from "./preflop";
import { TOURNOIS } from "./tournois";
import type { CourseModule, Lesson } from "./types";

export type { Block, CourseModule, Lesson, LessonLevel, QuizQuestion } from "./types";

export const MODULES: readonly CourseModule[] = [FONDATIONS, MATHS, PREFLOP, POSTFLOP, TOURNOIS, ADVERSAIRES, CARRIERE];
export const LESSONS: readonly Lesson[] = MODULES.flatMap((module) => module.lessons);

export const lessonById = (id: string): Lesson | undefined => LESSONS.find((lesson) => lesson.id === id);
export const moduleOf = (lessonId: string): CourseModule | undefined =>
  MODULES.find((module) => module.lessons.some((lesson) => lesson.id === lessonId));

/** Leçon suivante dans l'ordre du programme. */
export function nextLesson(id: string): Lesson | undefined {
  const index = LESSONS.findIndex((lesson) => lesson.id === id);
  return index < 0 ? undefined : LESSONS[index + 1];
}
