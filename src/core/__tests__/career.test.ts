import { describe, expect, it } from "vitest";
import { ledgerOf, limitsFor } from "../bankroll/limits";
import { mentalInsights, type MentalSession } from "../mental/insights";
import { emptyMemory, mergeMemory, recordAnswer, recordHands, recordLesson } from "../training/memory";

describe("capital", () => {
  const cash = (capital: number, level: "prudent" | "normal" | "agressif") => limitsFor(capital, level).find((advice) => advice.rule.id === "cash")!;

  it("propose la plus haute limite couverte, et la suivante", () => {
    expect(cash(300, "normal")).toMatchObject({ stake: 10, floor: 300, next: 20, climbAt: 600 });
    expect(cash(299, "normal").stake).toBe(5);
    expect(cash(300, "prudent").stake).toBe(5);
    expect(cash(300, "agressif").stake).toBe(10);
  });

  it("reste honnête quand le capital ne suffit pas, ou dépasse tout", () => {
    expect(cash(10, "normal")).toMatchObject({ stake: null, floor: 0, next: 2, climbAt: 60 });
    expect(cash(1e6, "normal")).toMatchObject({ stake: 2000, next: null, climbAt: null });
  });

  it("suit le capital et mesure la pire descente des sessions seules", () => {
    const ledger = ledgerOf([
      { date: "2026-01-01", amount: 200, session: false },
      { date: "2026-01-02", amount: 50, session: true },
      { date: "2026-01-03", amount: -80, session: true },
      { date: "2026-01-04", amount: -100, session: false },
      { date: "2026-01-05", amount: 20, session: true },
    ]);
    expect(ledger).toEqual({ capital: [200, 250, 170, 70, 90], results: [0, 50, -30, -30, -10], total: 90, profit: -10, drop: 80 });
  });
});

describe("journal", () => {
  const session = (day: number, changes: Partial<MentalSession>): MentalSession => ({
    startedAt: `2026-01-${String(day).padStart(2, "0")}T20:00:00Z`,
    endedAt: `2026-01-${String(day).padStart(2, "0")}T21:00:00Z`,
    energy: 4,
    grade: "A",
    tilt: 0,
    triggers: [],
    ...changes,
  });

  it("ne conclut rien avec trop peu de sessions", () => {
    expect(mentalInsights([session(1, { grade: "C", energy: 1, tilt: 3, triggers: ["Fatigue"] })]).findings).toEqual([]);
    expect(mentalInsights([]).sessions).toBe(0);
  });

  it("relie la fatigue au niveau de jeu, et nomme le déclencheur principal", () => {
    const sessions = [1, 2, 3, 4].flatMap((day) => [session(day, {}), session(day + 10, { energy: 1, grade: "C", tilt: 2, triggers: ["Gros coup perdu"] })]);
    const { findings, best, tilted, triggers } = mentalInsights(sessions);
    expect([best, tilted]).toEqual([0.5, 0.5]);
    expect(triggers).toEqual([{ name: "Gros coup perdu", count: 4 }]);
    expect(findings.join(" ")).toMatch(/Fatigué.*gros coup perdu/);
  });

  it("oublie les sessions en cours", () => {
    expect(mentalInsights([session(1, { endedAt: null, grade: null })]).sessions).toBe(0);
  });
});

describe("progression sur deux appareils", () => {
  const answer = (good: boolean, now: number) => ({ item: "q", topic: "cotes", good, now, day: "2026-01-01" });

  it("garde le parcours le plus avancé, sans rien compter deux fois", () => {
    const phone = recordLesson(recordAnswer(emptyMemory(), answer(true, 1)), "regles", 60, "2026-01-01", "2026-01-01");
    const desk = recordHands(recordLesson([1, 2, 3].reduce((memory, now) => recordAnswer(memory, answer(false, now)), emptyMemory()), "regles", 100, "2026-01-02", "2026-01-02"), 12, "2026-01-03");
    const both = mergeMemory(phone, desk);
    expect(both.topics.cotes.seen).toBe(3);
    expect(both.items.q.seen).toBe(3);
    expect(both.lessons.regles.score).toBe(100);
    expect(Object.keys(both.days).sort()).toEqual(["2026-01-01", "2026-01-02", "2026-01-03"]);
    expect(mergeMemory(both, both)).toEqual(both);
    expect(mergeMemory(desk, phone)).toEqual(both);
  });
});
