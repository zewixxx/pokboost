import { describe, expect, it } from "vitest";
import { analyzeHand } from "../analysis/analyze";
import { handValue } from "../analysis/postflop";
import { isMistake, type HandAnalysis } from "../analysis/types";
import { composeHand, type ComposeInput } from "../hand/compose";
import type { VillainProfile } from "../analysis/model";
import { balanceGap } from "../hand/build";

const run = (input: Omit<ComposeInput, "id">, profile?: VillainProfile): HandAnalysis => {
  const hand = composeHand({ id: "t", ...input });
  expect(Math.abs(balanceGap(hand))).toBeLessThan(0.02);
  const analysis = analyzeHand(hand, { profile });
  if (!analysis) throw new Error("analyse vide");
  return analysis;
};
const last = (analysis: HandAnalysis) => analysis.decisions[analysis.decisions.length - 1];
const show = (title: string, analysis: HandAnalysis) => {
  if (!process.env.VERBOSE) return;
  console.log(`\n# ${title}`);
  for (const d of analysis.decisions)
    console.log(
      `  [${d.street}] ${d.quality} (${d.method}, -${d.evLoss}) ${d.headline} — ${d.detail}\n     ` +
        d.options.map((o) => `${o.played ? "*" : ""}${o.type}${o.to ? ` ${o.to}` : ""}${o.ev !== undefined ? ` ev=${o.ev}` : ""}${o.frequency !== undefined ? ` f=${Math.round(o.frequency * 100)}` : ""}`).join(" | "),
    );
};

describe("analyse préflop", () => {
  it("valide les ouvertures normales et signale les trop larges", () => {
    const good = run({ hero: "BTN", cards: { BTN: "AhTd" }, line: "BTN r2.5" });
    expect(last(good).quality).toBe("bon");
    expect(last(good).rangeTag).toBe("dans");
    const bad = run({ hero: "UTG", cards: { UTG: "Jh4d" }, line: "UTG r2.5" });
    show("J4o UTG", bad);
    expect(isMistake(last(bad).quality)).toBe(true);
    expect(last(bad).kind).toBe("entree-trop-large");
    expect(last(bad).rangeTag).toBe("hors");
  });

  it("signale une main premium abandonnée", () => {
    const fold = run({ hero: "CO", cards: { CO: "AsAd" }, line: "CO f" });
    show("AA passé au CO", fold);
    expect(isMistake(last(fold).quality)).toBe(true);
    const trash = run({ hero: "CO", cards: { CO: "7s2d" }, line: "CO f" });
    expect(last(trash).quality).toBe("bon");
  });

  it("compare un paiement de tapis aux cotes du pot", () => {
    const good = run({ hero: "BB", cards: { BB: "QsQd" }, format: "mtt", stack: 15, ante: 0.12, line: "CO ai, BB c | 2h7c9d: | Js: | 3c:" });
    show("QQ paie 15 bb", good);
    expect(last(good).quality).toBe("bon");
    const bad = run({ hero: "BB", cards: { BB: "Jh5d" }, format: "mtt", stack: 15, ante: 0.12, line: "CO ai, BB c | 2h7c9d: | Js: | 3c:" });
    show("J5o paie 15 bb", bad);
    expect(isMistake(last(bad).quality)).toBe(true);
    expect(last(bad).kind).toBe("call-trop-large");
  });

  it("utilise l'équilibre tapis ou passe avec un petit tapis", () => {
    const missed = run({ hero: "SB", cards: { SB: "Ah7d" }, format: "mtt", stack: 8, ante: 0.12, line: "SB f" });
    show("A7o passé en SB à 8 bb", missed);
    expect(last(missed).method).toBe("nash");
    expect(isMistake(last(missed).quality)).toBe(true);
    const fine = run({ hero: "UTG", cards: { UTG: "9h4d" }, format: "mtt", stack: 8, ante: 0.12, line: "UTG f" });
    expect(last(fine).quality).toBe("bon");
  });
});

describe("analyse postflop", () => {
  it("approuve une mise de valeur évidente et un bon abandon", () => {
    const value = run({
      hero: "BTN",
      cards: { BTN: "AhKd", BB: "KcJs" },
      line: "BTN r2.5, BB c | Ks7d2c: BB x, BTN b1.8, BB c | 5h: BB x, BTN b6, BB c | 9s: BB x, BTN b14, BB c",
    });
    show("AK trois mises", value);
    expect(value.decisions.filter((d) => isMistake(d.quality))).toHaveLength(0);
    const fold = run({
      hero: "BB",
      cards: { BB: "8h6h" },
      line: "BTN r2.5, BB c | KsQd2c: BB x, BTN b3.6, BB f",
    });
    show("86s couché sur KQ2", fold);
    expect(last(fold).quality).toBe("bon");
  });

  // Miser ou checker une bonne main au flop se vaut presque : ces mises classiques ne doivent jamais passer pour des fautes.
  it.each([
    ["deux as sur un tableau bas", "CO", { CO: "AdAc" }, "CO r2.5, BTN c | 3h3d4s: CO b4.25, BTN f"],
    ["une paire supérieure hors de position", "SB", { SB: "KhKd" }, "SB r3, BB c | Jc3h7s: SB b2, BB f"],
    ["un brelan", "SB", { SB: "9d9s" }, "SB r3, BB c | Qd3h9h: SB b4, BB f"],
    ["une couleur", "HJ", { HJ: "Ac9c" }, "HJ r2.5, CO c | 5c3c8c: HJ b4.25, CO f"],
    ["un brelan dans un pot sur-relancé", "BB", { BB: "KsKd" }, "BTN r2.5, BB r9, BTN c | Kh7s2d: BB b10, BTN f"],
    ["la meilleure paire en position", "BTN", { BTN: "AhJh" }, "BTN r2.5, BB c | Js8d2c: BB x, BTN b2, BB f"],
  ])("n'accuse pas une mise de valeur au flop : %s", (title, hero, cards, line) => {
    const analysis = run({ hero, cards, line } as Omit<ComposeInput, "id">);
    show(title, analysis);
    expect(["bon", "correct"]).toContain(last(analysis).quality);
  });

  it("juge un tirage sur ses cartes gagnantes, et l'air pour ce qu'il est", () => {
    const line = "BTN r2.5, BB c | 9c6d2s: BB x, BTN b1.8";
    const draw = run({ hero: "BB", cards: { BB: "8h7h" }, line: `${line}, BB f` });
    show("87s couché sur 962", draw);
    expect(last(draw).kind).toBe("fold-trop-serre");
    expect(isMistake(last(draw).quality)).toBe(true);
    const called = run({ hero: "BB", cards: { BB: "8h7h" }, line: `${line}, BB c` });
    expect(last(called).quality).toBe("bon");
    const air = run({ hero: "BB", cards: { BB: "Jh4h" }, line: "BTN r2.5, BB c | AcKd8s: BB x, BTN b3.6, BB c" });
    show("J4s qui paie sur AK8", air);
    expect(last(air).kind).toBe("call-trop-large");
    expect(handValue(0.35, 10, 50, false, 1, 1)).toBeGreaterThan(1.5 * handValue(0.35, 10, 50, false, 1));
  });

  it("repère un abandon et un paiement coûteux à la river", () => {
    const line = "BTN r2.5, BB c | Ts7d2c: BB x, BTN b1.8, BB c | 5h: BB x, BTN x | 3s: BB x, BTN b4";
    const nuts = run({ hero: "BB", cards: { BB: "TdTh" }, line: `${line}, BB f` });
    show("brelan couché", nuts);
    expect(last(nuts).quality).toBe("grosse-erreur");
    expect(last(nuts).kind).toBe("fold-trop-serre");
    const air = run({ hero: "BB", cards: { BB: "9h8h" }, line: `${line}, BB c` });
    show("neuf haut qui paie", air);
    expect(isMistake(last(air).quality)).toBe(true);
    expect(last(air).kind).toBe("call-trop-large");
  });

  it("repère une mise de valeur oubliée à la river en position", () => {
    const missed = run({
      hero: "BTN",
      cards: { BTN: "7h7c", BB: "Ad9d" },
      line: "BTN r2.5, BB c | Ks7d2c: BB x, BTN b1.8, BB c | 5h: BB x, BTN b6, BB c | 9s: BB x, BTN x",
    });
    show("brelan qui checke la river", missed);
    expect(isMistake(last(missed).quality)).toBe(true);
    expect(last(missed).kind).toBe("mise-manquee");
  });

  it("déconseille le bluff contre un payeur", () => {
    const line = "BTN r2.5, BB c | Ks7d2c: BB x, BTN b1.8, BB c | 5h: BB x, BTN b6, BB c | 9s: BB x, BTN b15, BB f";
    const standard = run({ hero: "BTN", cards: { BTN: "QhJh" }, line });
    const station = run({ hero: "BTN", cards: { BTN: "QhJh" }, line }, "large");
    show("bluff QJ, standard", standard);
    show("bluff QJ, payeur", station);
    expect(last(station).evLoss).toBeGreaterThan(last(standard).evLoss);
    expect(last(station).evLoss).toBeGreaterThan(0.5);
  });

  it("analyse un pot à trois joueurs et un pot relancé sans planter", () => {
    const multi = run({
      hero: "BB",
      cards: { BB: "9h8h" },
      line: "CO r2.5, BTN c, BB c | Th7h2c: BB x, CO b5, BTN c, BB r18, CO f, BTN c | Kd: BB b30, BTN f",
    });
    show("gros tirage à trois", multi);
    expect(multi.decisions.length).toBe(4);
    const raised = run({
      hero: "CO",
      cards: { CO: "AsQs" },
      line: "CO r2.5, BTN r8, CO c | Qd8s3h: CO x, BTN b9, CO c | 4c: CO x, BTN b24, CO c | 2d: CO x, BTN ai, CO c",
    });
    show("AQ pot 3-bet", raised);
    expect(raised.decisions.length).toBe(8);
  });

  it("donne deux fois le même verdict pour la même main", () => {
    const spot = {
      hero: "BTN",
      cards: { BTN: "AhKd" },
      line: "BTN r2.5, BB c | Ks7d2c: BB x, BTN b1.8, BB c | 5h: BB x, BTN b6, BB c | 9s: BB x, BTN b14, BB f",
    } as const;
    expect(run(spot).decisions).toEqual(run(spot).decisions);
  });
});
