import { describe, expect, it } from "vitest";
import { classIndex } from "../combos";
import { bountyInChips, requiredEquity } from "../icm/bounty";
import { bubbleFactor, chipChop, icm, icmDeal } from "../icm/icm";
import { solvePushFold } from "../nash/pushfold";
import { solveResteal } from "../nash/resteal";
import { classRange, formatClassRange, rangeFraction } from "../range";

describe("ICM", () => {
  it("retrouve l'exemple classique à trois joueurs", () => {
    // 5 000 / 3 000 / 2 000 pour 50 / 30 / 20.
    const values = icm([5000, 3000, 2000], [50, 30, 20]);
    expect(values[0]).toBeCloseTo(38.39, 1);
    expect(values[1]).toBeCloseTo(32.75, 1);
    expect(values[2]).toBeCloseTo(28.86, 1);
    expect(values.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 9);
  });

  it("le calcul pour les grands champs concorde avec le calcul exact", () => {
    const stacks = [12, 9, 31, 5, 18, 22, 7, 14, 3, 27, 11, 8];
    const prizes = [300, 200, 140, 90, 60, 40];
    const exact = icm(stacks, prizes);
    // Un treizième joueur presque sans jetons fait basculer sur l'autre méthode.
    const large = icm([...stacks, 1e-7], prizes);
    exact.forEach((value, i) => expect(large[i]).toBeCloseTo(value, 2));
  });

  it("tient 200 joueurs", () => {
    const stacks = Array.from({ length: 200 }, (_, i) => 10 + (i % 37));
    const prizes = Array.from({ length: 27 }, (_, i) => 1000 / (i + 1));
    const values = icm(stacks, prizes);
    expect(values.reduce((a, b) => a + b, 0)).toBeCloseTo(prizes.reduce((a, b) => a + b, 0), 1);
  });

  it("calcule les partages et la pression de bulle", () => {
    expect(chipChop([50, 30, 20], [50, 30, 20])).toEqual([40, 32, 28]);
    const deal = icmDeal([50, 30, 20], [50, 30, 20], 10);
    expect(deal.reduce((a, b) => a + b, 0)).toBeCloseTo(90, 6);
    // Satellite : deux places identiques à trois joueurs, le tapis moyen ne doit presque jamais payer.
    const bubble = bubbleFactor([40, 40, 10], [100, 100], 0, 1);
    expect(bubble.factor).toBeGreaterThan(3);
    // En duel il n'y a aucune pression.
    expect(bubbleFactor([60, 40], [65, 35], 0, 1).factor).toBeCloseTo(1, 6);
  });

  it("traduit une prime en jetons", () => {
    const chips = bountyInChips({ bounty: 5, immediateShare: 0.5, prizePart: 5, startingStack: 10000, ownBountyValue: 0 });
    expect(chips).toBe(5000);
    const equity = requiredEquity(5000, 7500, 5000);
    expect(equity.without).toBeCloseTo(0.4, 6);
    expect(equity.with).toBeCloseTo(0.2857, 3);
  });
});

describe("équilibre tapis ou passe", () => {
  it("retrouve les valeurs connues en duel à 10 bb", () => {
    const result = solvePushFold({ stacks: [10, 10] });
    // Valeurs publiées : environ 58 % de tapis et 37 % de paiements.
    expect(result.pushFraction[0]).toBeGreaterThan(0.56);
    expect(result.pushFraction[0]).toBeLessThan(0.6);
    expect(result.callFraction[0][1]).toBeGreaterThan(0.355);
    expect(result.callFraction[0][1]).toBeLessThan(0.39);
    expect(result.exploitability).toBeLessThan(0.005);
    expect(result.push[0][classIndex("AA")]).toBe(1);
    expect(result.push[0][classIndex("72o")]).toBe(0);
  });

  it("élargit quand les tapis raccourcissent et quand il y a des antes", () => {
    const deep = solvePushFold({ stacks: [15, 15], iterations: 300 }).pushFraction[0];
    const short = solvePushFold({ stacks: [5, 5], iterations: 300 }).pushFraction[0];
    const ante = solvePushFold({ stacks: [15, 15], ante: 0.125, iterations: 300 }).pushFraction[0];
    expect(short).toBeGreaterThan(deep + 0.2);
    expect(ante).toBeGreaterThan(deep);
  });

  it("à neuf joueurs, la range s'élargit avec la position", () => {
    const result = solvePushFold({ stacks: new Array(9).fill(10), ante: 0.111, iterations: 250 });
    const fractions = result.pushFraction;
    for (let i = 1; i < fractions.length; i++) expect(fractions[i]).toBeGreaterThan(fractions[i - 1] - 0.005);
    expect(fractions[0]).toBeGreaterThan(0.1);
    expect(fractions[0]).toBeLessThan(0.22);
    expect(fractions[6]).toBeGreaterThan(0.35);
  });

  it("l'ICM resserre nettement les paiements", () => {
    const chips = solvePushFold({ stacks: [10, 10, 10], iterations: 300 });
    const money = solvePushFold({ stacks: [10, 10, 10], payouts: [50, 50], iterations: 300 });
    expect(money.unit).toBe("argent");
    expect(money.callFraction[1][2]).toBeLessThan(chips.callFraction[1][2] * 0.7);
  });
});

describe("sur-relance à tapis", () => {
  it("plus l'ouverture est large, plus on fait tapis", () => {
    const base = { openSize: 2, stack: 18, heroPosted: 1, dead: 1.5 };
    const wide = solveResteal({ ...base, openRange: classRange("45%") });
    const tight = solveResteal({ ...base, openRange: classRange("15%") });
    expect(wide.shoveFraction).toBeGreaterThan(tight.shoveFraction + 0.05);
    expect(wide.shove[classIndex("AKo")]).toBe(1);
    expect(wide.callRange[classIndex("AA")]).toBeCloseTo(1, 1);
    expect(rangeFraction(wide.shove)).toBeLessThan(0.6);
    expect(formatClassRange(wide.shove)).toContain("A");
  });
});
