import { describe, expect, it } from "vitest";
import { findLeaks } from "../analysis/leaks";
import type { DecisionSummary } from "../analysis/leaks";
import type { MistakeKind } from "../analysis/types";
import { parseCards } from "../cards";
import { LESSONS, MODULES, lessonById } from "../courses";
import type { Street } from "../hand/types";
import { CHARTS } from "../preflop/charts";
import { parseRange } from "../range";

describe("cours", () => {
  it("chaque leçon est complète et son contenu est valide", () => {
    expect(new Set(LESSONS.map((lesson) => lesson.id)).size).toBe(LESSONS.length);
    expect(LESSONS.length).toBeGreaterThanOrEqual(30);
    for (const lesson of LESSONS) {
      expect(lesson.keep.length, lesson.id).toBeGreaterThanOrEqual(2);
      expect(lesson.quiz.length, lesson.id).toBeGreaterThanOrEqual(1);
      for (const question of lesson.quiz) {
        expect(question.choices[question.answer], `${lesson.id} : ${question.question}`).toBeTruthy();
        expect(question.why.length).toBeGreaterThan(10);
      }
      for (const block of lesson.blocks) {
        if (block.kind === "cartes")
          for (const text of [block.hand, block.board, block.versus])
            if (text) expect(parseCards(text).length, `${lesson.id} : ${text}`).toBe(text.length / 2);
        if (block.kind === "range") expect(parseRange(block.notation).errors, lesson.id).toEqual([]);
        if (block.kind === "preflop") expect(CHARTS.some((chart) => chart.id === block.chart), block.chart).toBe(true);
        if (block.kind === "tableau") for (const row of block.rows) expect(row.length, lesson.id).toBe(block.head.length);
      }
    }
    expect(MODULES.every((module) => module.lessons.length >= 4)).toBe(true);
  });

  it("chaque fuite renvoie vers une leçon qui existe", () => {
    const kinds: MistakeKind[] = ["fold-trop-serre", "entree-trop-large", "call-trop-large", "trop-passif", "mise-manquee", "bluff-de-trop", "taille", "ordre"];
    const streets: Street[] = ["preflop", "flop", "turn", "river"];
    for (const kind of kinds)
      for (const street of streets)
        for (const facingBet of [true, false]) {
          const decision: DecisionSummary = {
            handId: "a", sessionId: "s", playedAt: "2026-01-01", street, position: "CO", quality: "erreur", kind, evLoss: 1, solid: false, action: "call", facingBet,
          };
          const [leak] = findLeaks([decision], 10);
          expect(lessonById(leak.plan.lesson.id), leak.plan.lesson.id).toBeDefined();
        }
  });
});
