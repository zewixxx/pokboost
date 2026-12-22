import { describe, expect, it } from "vitest";
import { CHARTS } from "../preflop/charts";
import { createRng } from "../rng";
import { dayPoints, emptyMemory, recordAnswer, recordLesson, review, streak } from "../training/memory";
import { equityQuestion, estimateScore, mathQuestion, TOPIC_LABEL, type MathTopic } from "../training/maths";
import { describeChart, gradeOptions, gradePush, preflopQuestion, pushQuestion } from "../training/preflop";
import { gradeRiver, RIVER_SPOTS, rangeAccuracy, riverQuestion } from "../training/river";

describe("mémoire d'entraînement", () => {
  it("rapproche les erreurs et espace les réussites", () => {
    const now = 1_000_000;
    const wrong = review(undefined, false, now);
    expect(wrong.box).toBe(0);
    expect(wrong.due - now).toBeLessThan(5 * 60_000);
    let item = wrong;
    for (let i = 0; i < 4; i++) item = review(item, true, now);
    expect(item.box).toBe(4);
    expect(item.due - now).toBeGreaterThan(5 * 24 * 3600_000);
  });
  it("compte les jours de suite", () => {
    let memory = emptyMemory();
    const today = new Date(2026, 2, 10);
    for (const day of ["2026-03-07", "2026-03-08", "2026-03-09"])
      for (let i = 0; i < 20; i++) memory = recordAnswer(memory, { topic: "t", good: true, now: 0, day });
    expect(streak(memory, today, 20)).toBe(3);
    memory = recordLesson(memory, "cotes", 80, "2026-03-10", "2026-03-10");
    expect(dayPoints(memory.days["2026-03-10"])).toBe(10);
    expect(streak(memory, today, 10)).toBe(4);
    expect(streak(memory, new Date(2026, 2, 20), 10)).toBe(0);
  });
});

describe("questions préflop", () => {
  it("propose toujours une bonne réponse et une phrase claire", () => {
    const rng = createRng(5);
    for (let i = 0; i < 400; i++) {
      const question = preflopQuestion(rng, CHARTS, emptyMemory(), 0);
      const { best } = gradeOptions(question.options, question.options[0].action);
      expect(gradeOptions(question.options, best.action).verdict).toBe("juste");
      expect(question.options.reduce((sum, option) => sum + option.frequency, 0)).toBeCloseTo(1, 4);
      expect(describeChart(question.chart)).toMatch(/Tu/);
    }
  });
  it("corrige le tapis ou passe avec l'équilibre", () => {
    const rng = createRng(6);
    for (let i = 0; i < 12; i++) {
      const question = pushQuestion(rng, { depths: [5, 8, 10], ante: 0.12, modes: ["ouvrir", "payer"] });
      expect(Number.isFinite(question.ev)).toBe(true);
      expect(question.hero).not.toBe(question.villain);
      const verdicts = [gradePush(question, true), gradePush(question, false)];
      expect(verdicts.includes("juste") || verdicts.every((v) => v === "accepte")).toBe(true);
    }
  });
});

describe("calculs", () => {
  it("chaque question a quatre réponses distinctes au plus et une bonne", () => {
    const rng = createRng(8);
    for (const topic of Object.keys(TOPIC_LABEL).filter((key) => key !== "equite") as MathTopic[])
      for (let i = 0; i < 60; i++) {
        const question = mathQuestion(rng, [topic]);
        expect(question.answer, `${topic} : ${question.prompt}`).toBeGreaterThanOrEqual(0);
        expect(question.choices.length).toBeGreaterThanOrEqual(3);
        const labels = question.choices.map((choice) => choice.label + (choice.cards ?? []).join());
        expect(new Set(labels).size).toBe(labels.length);
      }
  });
  it("note les estimations d'équité", () => {
    const rng = createRng(9);
    for (let i = 0; i < 25; i++) {
      const question = equityQuestion(rng);
      expect(question.answer).toBeGreaterThan(5);
      expect(question.answer).toBeLessThan(95);
    }
    expect(estimateScore(50, 51)).toBe(100);
    expect(estimateScore(50, 60)).toBe(52);
    expect(estimateScore(50, 90)).toBe(0);
  });
});

describe("river corrigée par le solveur", () => {
  it("prépare vite des décisions cohérentes pour chaque situation", () => {
    const rng = createRng(21);
    for (const spot of RIVER_SPOTS) {
      let found = 0;
      const started = performance.now();
      let tries = 0;
      while (found < 4 && tries++ < 30) {
        const question = riverQuestion(rng, [spot]);
        if (!question) continue;
        found++;
        const graded = question.options.map((_, i) => gradeRiver(question, i));
        expect(graded.some((g) => g.verdict === "juste")).toBe(true);
        expect(graded.some((g) => g.verdict !== "juste")).toBe(true);
        expect(question.board).not.toContain(question.hand[0]);
      }
      expect(found, spot.id).toBe(4);
      if (process.env.VERBOSE) console.log(`${spot.id} : ${((performance.now() - started) / tries).toFixed(0)} ms par tirage, ${tries} tirages`);
    }
  }, 60_000);
  it("note une range repeinte", () => {
    const reference = new Float32Array(169).fill(0, 0).map((_, i) => (i < 10 ? 1 : 0));
    const combos = new Uint8Array(169).fill(4);
    expect(rangeAccuracy(reference, reference, combos)).toBe(1);
    expect(rangeAccuracy(new Float32Array(169), reference, combos)).toBe(0);
  });
});
