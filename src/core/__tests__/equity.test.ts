import { describe, expect, it } from "vitest";
import { parseCards } from "../cards";
import { CLASS_NAME, classIndex, comboIndex } from "../combos";
import { classVsRange, computeEquity, equityHands, equityMonteCarlo, equityPostflop } from "../equity";
import { classEquity, pairCounts } from "../equity/matrix";
import { handOrder } from "../handOrder";
import { classRange, parseRange, rangeFraction, topFraction } from "../range";

const range = (text: string) => parseRange(text).range;
const hand = (text: string) => parseCards(text) as [number, number];

describe("matrice d'équité préflop", () => {
  it("donne les valeurs de référence", () => {
    const eq = (a: string, b: string) => classEquity(classIndex(a), classIndex(b)) * 100;
    expect(eq("AA", "KK")).toBeCloseTo(81.95, 1);
    expect(eq("AKs", "QQ")).toBeCloseTo(46.05, 1);
    expect(eq("JTs", "AKo")).toBeCloseTo(40.51, 1);
    expect(eq("QQ", "AKs") + eq("AKs", "QQ")).toBeCloseTo(100, 3);
  });

  it("compte les confrontations possibles", () => {
    const pairs = pairCounts();
    const count = (a: string, b: string) => pairs[classIndex(a) * 169 + classIndex(b)];
    expect(count("AA", "KK")).toBe(36);
    expect(count("AA", "AA")).toBe(6);
    expect(count("AKs", "AKs")).toBe(12);
    expect(count("AA", "AKo")).toBe(36);
    expect(count("72o", "AKo")).toBe(144);
    expect(pairs.reduce((sum, value) => sum + value, 0)).toBe(1326 * 1225);
  });

  it("AA gagne 85,2 % contre une main au hasard, 72o 34,6 %", () => {
    const all = new Float32Array(169).fill(1);
    expect(classVsRange(classIndex("AA"), all) * 100).toBeCloseTo(85.2, 1);
    expect(classVsRange(classIndex("72o"), all) * 100).toBeCloseTo(34.6, 1);
  });
});

describe("équité main contre main", () => {
  it("énumère toutes les fins de coup", () => {
    const flop = equityHands([hand("AhKh"), hand("QsQd")], parseCards("Th4h2c"));
    expect(flop.samples).toBe(990);
    // 9 cœurs, 3 as et 3 rois : quinze outs, un peu plus d'une chance sur deux.
    expect(flop.equity[0] * 100).toBeCloseTo(55.35, 1);
    expect(flop.equity[0] + flop.equity[1]).toBeCloseTo(1, 9);
  });

  it("gère trois joueurs et les partages", () => {
    const split = equityHands([hand("AhKd"), hand("AcKs"), hand("2c2d")], parseCards("AsKh7c7d9s"));
    expect(split.equity).toEqual([0.5, 0.5, 0]);
    expect(split.tie[0]).toBe(1);
  });
});

describe("équité range contre range", () => {
  it("postflop : le calcul exact et le tirage au sort concordent", () => {
    const a = range("TT+, AQs+, AKo");
    const b = range("22-99, ATs-AJs, KQs, QJs, JTs, T9s");
    const board = parseCards("Jh8h3c");
    const exact = equityPostflop(a, b, board);
    const sampled = equityMonteCarlo([a, b], board, { samples: 120_000, seed: 3 })!;
    expect(Math.abs(exact.equityA - sampled.equity[0])).toBeLessThan(0.006);
    expect(exact.boards).toBe(1176);
    expect(exact.categoriesA.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 6);
  });

  it("postflop : cohérent avec l'énumération main contre main", () => {
    const board = parseCards("Th4h2c");
    const exact = equityPostflop(range("AhKh"), range("QsQd"), board);
    const direct = equityHands([hand("AhKh"), hand("QsQd")], board);
    expect(exact.equityA).toBeCloseTo(direct.equity[0], 9);
    expect(exact.byComboA[comboIndex(...hand("AhKh"))]).toBeCloseTo(direct.equity[0], 6);
    // Un cœur au turn est très bon pour le héros, une brique est mauvaise.
    expect(exact.byNextCard[parseCards("7h")[0]]).toBeGreaterThan(0.9);
    expect(exact.byNextCard[parseCards("3s")[0]]).toBeLessThan(0.45);
  });

  it("préflop : la matrice et le tirage au sort concordent", () => {
    const a = range("77+, AJs+, AQo+");
    const b = range("22+, A2s+, KTs+, ATo+, KQo");
    const exact = computeEquity({ ranges: [a, b], board: [] })!;
    expect(exact.method).toBe("exact");
    const sampled = equityMonteCarlo([a, b], [], { samples: 150_000, seed: 9 })!;
    expect(Math.abs(exact.equity[0] - sampled.equity[0])).toBeLessThan(0.006);
  });

  it("refuse une confrontation impossible", () => {
    expect(computeEquity({ ranges: [range("AhKh"), range("AhQd")], board: [] })).toBeNull();
    expect(computeEquity({ ranges: [range("AhKh"), range("QQ")], board: parseCards("AhKh2c") })).toBeNull();
  });
});

describe("classement des mains", () => {
  it("est crédible : paires et as en tête, 72o en queue", () => {
    const order = handOrder().map((id) => CLASS_NAME[id]);
    expect(order.slice(0, 4)).toEqual(["AA", "KK", "QQ", "JJ"]);
    expect(order.indexOf("JTs")).toBeLessThan(order.indexOf("K8o"));
    expect(order.indexOf("87s")).toBeLessThan(order.indexOf("Q8o"));
    expect(order.slice(-8)).toContain("72o");
  });

  it("topFraction tombe juste", () => {
    expect(rangeFraction(topFraction(0.15))).toBeCloseTo(0.15, 6);
    expect(rangeFraction(parseRange("15%").range)).toBeCloseTo(0.15, 5);
    expect(classRange("100%").every((w) => Math.abs(w - 1) < 1e-6)).toBe(true);
  });
});
