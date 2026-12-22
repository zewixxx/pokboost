import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYSIS_VERSION, type HandAnalysis } from "../../core/analysis/types";
import { composeHand } from "../../core/hand/compose";
import type { Hand } from "../../core/hand/types";

/** Chaque calcul prend un temps différent, et une main peut être en échec. */
const calls: string[] = [];
vi.mock("../../workers/engine", async (original) => {
  const actual = await original<typeof import("../../workers/engine")>();
  class Slow extends actual.Channel {
    stopped = false;
    async run(_: never, { hand }: never): Promise<never> {
      const { id } = hand as Hand;
      calls.push(id);
      await new Promise((resolve) => setTimeout(resolve, 2 + (calls.length % 5) * 4));
      if (this.stopped) throw new actual.Cancelled();
      if (id === "main-7") throw new Error("main illisible");
      return { handId: id, version: ANALYSIS_VERSION, profile: "standard", decisions: [], evLoss: 0, worst: "non-evalue" } satisfies HandAnalysis as never;
    }
    stop() {
      this.stopped = true;
    }
  }
  return { ...actual, Channel: Slow };
});

const { analyst, pauseAnalysis, pendingHands, startAnalysis } = await import("../analyst");
const { resetDatabase } = await import("../db");
const { addHands } = await import("../importer");
const { library, loadLibrary } = await import("../library");

const hands = (from: number, to: number): Hand[] =>
  Array.from({ length: to - from }, (_, i) => composeHand({ id: `main-${from + i}`, hero: "BTN", cards: { BTN: "AhKd" }, line: "BTN r2.5, BB f" }));

beforeEach(async () => {
  calls.length = 0;
  resetDatabase();
  await loadLibrary();
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 8, configurable: true });
});

describe("analyse de fond", () => {
  it("ne perd aucun résultat quand un enregistrement tombe pendant les calculs", async () => {
    await addHands(hands(0, 60));
    await startAnalysis();
    expect(pendingHands()).toEqual([]);
    expect(calls).toHaveLength(60);
    // Ce qui est affiché est bien ce qui est gardé.
    await loadLibrary();
    expect(library.get().decisions.size).toBe(60);
    expect(analyst.get().running).toBe(false);
  });

  it("prend en charge les mains arrivées en cours de route, une seule fois", async () => {
    await addHands(hands(0, 3));
    const running = startAnalysis();
    await addHands(hands(3, 30));
    void startAnalysis();
    void startAnalysis();
    expect(analyst.get().total).toBe(30);
    await running;
    expect(pendingHands()).toEqual([]);
    expect(new Set(calls).size).toBe(30);
    expect(calls).toHaveLength(30);
  });

  it("garde ce qui est fait quand on met en pause", async () => {
    await addHands(hands(0, 40));
    void startAnalysis();
    await new Promise((resolve) => setTimeout(resolve, 60));
    await pauseAnalysis();
    const left = pendingHands().length;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(40);
    await startAnalysis();
    expect(pendingHands()).toEqual([]);
  });
});
