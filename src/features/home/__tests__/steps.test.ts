/** Les trois carreaux du jour : ils s'allument avec les mêmes règles que le programme affiché. */
import { describe, expect, it } from "vitest";
import { emptyMemory, recordAnswer, recordHands, recordLesson, type TrainingMemory } from "../../../core/training/memory";
import { DEFAULT_SETTINGS } from "../../../data/settings";
import { programme, stepsDone } from "../programme";

const DAY = "2026-12-21";
const now = Date.parse("2026-12-21T12:00:00Z");
const answers = (memory: TrainingMemory, count: number): TrainingMemory => Array.from({ length: count }).reduce<TrainingMemory>((before) => recordAnswer(before, { topic: "cotes", good: true, now, day: DAY }), memory);
const shown = (memory: TrainingMemory) => programme({ memory, settings: DEFAULT_SETTINGS, today: DAY, now, worstHand: null, mistakes: 0 }).map((step) => step.done);

describe("carreaux du jour", () => {
  it("restent éteints au début de la journée", () => {
    expect(stepsDone(undefined)).toEqual([false, false, false]);
  });

  it("s'allument un par un, comme les étapes du programme", () => {
    let memory = answers(emptyMemory(), 9);
    expect(stepsDone(memory.days[DAY])).toEqual([false, false, false]);
    memory = answers(memory, 1);
    expect(stepsDone(memory.days[DAY])).toEqual([true, false, false]);
    expect(shown(memory)).toEqual(stepsDone(memory.days[DAY]));
    memory = recordLesson(memory, "ouvrir", 100, new Date(now).toISOString(), DAY);
    memory = recordHands(memory, 20, DAY);
    expect(stepsDone(memory.days[DAY])).toEqual([true, true, true]);
    expect(shown(memory)).toEqual([true, true, true]);
  });
});
