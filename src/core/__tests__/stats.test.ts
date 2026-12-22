import { describe, expect, it } from "vitest";
import { findLeaks, decisionScore, type DecisionSummary } from "../analysis/leaks";
import { parseCards } from "../cards";
import { drawsOf, outsOf } from "../draws";
import { composeHand } from "../hand/compose";
import { buildPots, settle } from "../hand/pots";
import { CHARTS, frequencies, playedRange } from "../preflop/charts";
import { findChart } from "../preflop/lookup";
import { allInEv } from "../stats/allInEv";
import { byPosition, curve, sessionsOf, summarize } from "../stats/aggregate";
import { countersFor, marginOfError, statById } from "../stats/facts";
import { profileOf } from "../stats/profiles";
import { rowOf, sumCounters } from "../stats/rows";
import {
  bankrollFor,
  cashVariance,
  outcomeRoi,
  riskOfRuin,
  spinOutcomes,
  tournamentOutcomes,
  tournamentVariance,
} from "../variance/variance";
import { payoutShares } from "../variance/payouts";

const cards = (text: string) => parseCards(text) as [number, number];

describe("pots et partage", () => {
  it("sépare le pot principal des pots annexes", () => {
    // Trois tapis : 10, 30, 50 (les 20 de trop ont déjà été rendus).
    expect(buildPots([10, 30, 30, 5], [false, false, false, true])).toEqual([
      { amount: 35, eligible: [0, 1, 2] },
      { amount: 40, eligible: [1, 2] },
    ]);
    const won = settle(
      [10, 30, 30, 5],
      [false, false, false, true],
      [cards("AsAd"), cards("KsKd"), cards("QsQd"), null],
      parseCards("2c7h9dJs3c"),
    );
    expect(won).toEqual([35, 40, 0, 0]);
  });
  it("partage en cas d'égalité", () => {
    const won = settle([10, 10], [false, false], [cards("AsKd"), cards("AdKs")], parseCards("2c7h9dJs3c"));
    expect(won).toEqual([10, 10]);
  });
});

describe("statistiques d'un joueur", () => {
  const hand = composeHand({
    id: "a",
    hero: "BTN",
    cards: { BTN: "AhKd", BB: "KcJs" },
    line: "CO r2.5, BTN r8, BB f, CO c | Ks7d2c: CO x, BTN b6, CO c | 5h: CO x, BTN b15, CO f",
  });
  it("compte 3-bet, c-bet et deuxième mise", () => {
    const hero = countersFor(hand, hand.hero);
    expect([hero.vpip, hero.pfr, hero.threeBetOpp, hero.threeBet]).toEqual([1, 1, 1, 1]);
    expect([hero.cbetOpp, hero.cbet, hero.turnCbetOpp, hero.turnCbet]).toEqual([1, 1, 1, 1]);
    expect(hero.wonWhenSawFlop).toBe(1);
    const co = countersFor(hand, hand.players.findIndex((p) => p.position === "CO"));
    expect([co.open, co.stealOpp, co.foldTo3BetOpp, co.foldTo3Bet]).toEqual([1, 1, 1, 0]);
    expect([co.foldToCbetOpp, co.foldToCbet, co.checkRaiseOpp, co.checkRaise]).toEqual([1, 0, 2, 0]);
  });
  it("compte la défense des blindes et le vol", () => {
    const steal = composeHand({ id: "b", hero: "BB", cards: { BB: "7h2d" }, line: "BTN r2.5, SB f, BB f" });
    const bb = countersFor(steal, steal.hero);
    expect([bb.foldToStealOpp, bb.foldToSteal, bb.vpip, bb.openOpp]).toEqual([1, 1, 0, 0]);
    const button = countersFor(steal, steal.players.findIndex((p) => p.position === "BTN"));
    expect([button.stealOpp, button.steal, button.wonWhenSawFlop]).toEqual([1, 1, 0]);
  });
  it("classe les joueurs et avoue quand l'échantillon est trop petit", () => {
    const base = countersFor(hand, hand.hero);
    expect(profileOf(base).id).toBe("inconnu");
    const station = { ...base, hands: 200, vpip: 96, pfr: 14, aggressive: 10, passive: 40 };
    expect(profileOf(station).id).toBe("station");
    expect(profileOf({ ...station, vpip: 24, pfr: 18, aggressive: 5, passive: 2 }).id).toBe("nit");
    expect(profileOf({ ...station, vpip: 48, pfr: 38, aggressive: 60, passive: 20 }).id).toBe("tag");
    expect(profileOf({ ...station, vpip: 110, pfr: 80, aggressive: 60, passive: 20 }).id).toBe("maniaque");
    expect(marginOfError(50, 10)).toBeGreaterThan(25);
    expect(marginOfError(50, 1000)).toBeLessThan(3.2);
    expect(statById("vpip").read(station).value).toBe(48);
  });
});

describe("EV des tapis", () => {
  it("retire la chance d'un tapis préflop", () => {
    const hand = composeHand({
      id: "c",
      format: "mtt",
      stack: 20,
      hero: "BTN",
      cards: { BTN: "AsAd", BB: "KsKd" },
      line: "BTN r2.2, BB ai, BTN c | Kh7d2c: | 3s: | 9h:",
    });
    const hero = hand.hero;
    expect(hand.net[hero]).toBeCloseTo(-20, 3);
    // 82 % d'équité sur un pot de 40,5 bb.
    expect(allInEv(hand, hero)).toBeCloseTo(0.8195 * 40.5 - 20, 1);
  });
  it("ne touche pas aux mains sans tapis avant la river", () => {
    const hand = composeHand({ id: "d", hero: "BTN", cards: { BTN: "AsAd" }, line: "BTN r2.5, BB c | Kh7d2c: BB x, BTN b2, BB f" });
    expect(allInEv(hand, hand.hero)).toBeNull();
    expect(rowOf(hand)!.ev).toBeCloseTo(hand.net[hand.hero], 6);
  });
});

describe("agrégats", () => {
  const hands = [0, 1, 2].map((i) =>
    composeHand({
      id: `h${i}`,
      hero: i === 2 ? "BB" : "BTN",
      cards: { BTN: "AsAd", BB: "7h2d" },
      line: "BTN r2.5, SB f, BB f",
      sessionId: i ? "s2" : "s1",
      playedAt: `2026-03-0${i + 1}T10:00:00.000Z`,
    }),
  );
  const rows = hands.map((hand) => rowOf(hand)!);
  it("additionne gains, positions, sessions et courbe", () => {
    expect(summarize(rows).net).toBeCloseTo(1.5 + 1.5 - 1, 6);
    expect(byPosition(rows).map((p) => [p.position, p.hands])).toEqual([["BTN", 2], ["BB", 1]]);
    expect(sessionsOf(rows).map((s) => [s.id, s.hands])).toEqual([["s2", 2], ["s1", 1]]);
    expect(curve(rows)[2].net).toBeCloseTo(2, 6);
    expect(sumCounters(rows.map((r) => r.counters)).steal).toBe(2);
  });
});

describe("fuites", () => {
  const decision = (i: number, bad: boolean): DecisionSummary => ({
    handId: `h${i}`,
    sessionId: `s${i % 4}`,
    playedAt: `2026-03-${String((i % 28) + 1).padStart(2, "0")}T10:00:00Z`,
    street: "river",
    position: "BB",
    quality: bad ? "erreur" : "bon",
    kind: bad ? "call-trop-large" : null,
    evLoss: bad ? 4 : 0,
    solid: true,
    action: "call",
    facingBet: true,
  });
  it("distingue une fuite structurelle d'une erreur isolée", () => {
    const list = Array.from({ length: 40 }, (_, i) => decision(i, i % 4 === 0 || i % 7 === 0));
    const [leak] = findLeaks(list, 1000);
    expect(leak.nature).toBe("structurelle");
    expect(leak.opportunities).toBe(40);
    expect(leak.cost).toBeCloseTo((leak.count * 4) / 10, 6);
    expect(leak.plan.steps.length).toBe(3);
    const [single] = findLeaks([decision(1, true), decision(2, false)], 100);
    expect(single.nature).toBe("ponctuelle");
    expect(single.trend).toBe("inconnue");
    expect(decisionScore(list)!).toBeLessThan(25);
    expect(decisionScore(Array.from({ length: 40 }, (_, i) => decision(i, i === 3)))!).toBeGreaterThan(85);
    expect(decisionScore(list.slice(0, 5))).toBeNull();
  });
});

describe("tirages", () => {
  it("reconnaît tirages et outs", () => {
    expect(drawsOf(cards("9h8h"), parseCards("Th7h2c"))).toMatchObject({ flushDraw: true, openEnded: true });
    expect(outsOf(cards("9h8h"), parseCards("Th7h2c")).length).toBeGreaterThanOrEqual(15);
    expect(drawsOf(cards("AhKd"), parseCards("Qs7h2c"))).toMatchObject({ flushDraw: false, gutshot: false, overcards: 2 });
    expect(drawsOf(cards("9h8d"), parseCards("Qs6h5c"))).toMatchObject({ openEnded: false, gutshot: true });
    expect(drawsOf(cards("Ah2d"), parseCards("3s4h9c"))).toMatchObject({ gutshot: true });
    expect(outsOf(cards("AhKh"), parseCards("Qh7h2c")).length).toBe(15);
  });
});

describe("tableaux préflop", () => {
  it("gardent des fréquences valides et une largeur croissante avec la position", () => {
    for (const chart of CHARTS)
      for (let hand = 0; hand < 169; hand++) {
        const f = frequencies(chart, hand);
        const sum = f.raise + f.call + f.limp + f.allin + f.fold;
        expect(sum, `${chart.id} ${hand}`).toBeCloseTo(1, 5);
        expect(Math.min(f.raise, f.call, f.limp, f.allin, f.fold)).toBeGreaterThanOrEqual(0);
      }
    const width = (hero: "UTG" | "HJ" | "CO" | "BTN") => {
      const match = findChart({ game: "cash", depth: 100, situation: "ouverture", players: 6, hero })!;
      expect(match.approximate).toBe(false);
      return playedRange(match.chart).reduce((sum, value) => sum + value, 0);
    };
    expect(width("UTG")).toBeLessThan(width("HJ"));
    expect(width("HJ")).toBeLessThan(width("CO"));
    expect(width("CO")).toBeLessThan(width("BTN"));
  });
  it("trouve un tableau pour chaque situation courante et le dit quand il est approché", () => {
    expect(findChart({ game: "cash", depth: 100, situation: "face-ouverture", players: 6, hero: "BB", villain: "BTN" })!.approximate).toBe(false);
    expect(findChart({ game: "mtt", depth: 40, situation: "face-ouverture", players: 8, hero: "BB", villain: "CO" })!.approximate).toBe(false);
    expect(findChart({ game: "cash", depth: 100, situation: "face-3bet", players: 6, hero: "BTN", villain: "BB" })).not.toBeNull();
    expect(findChart({ game: "mtt", depth: 40, situation: "face-3bet", players: 8, hero: "CO", villain: "BTN" })!.approximate).toBe(true);
    expect(findChart({ game: "spin", depth: 20, situation: "ouverture", players: 3, hero: "BTN" })!.chart.game).toBe("spin");
    expect(findChart({ game: "cash", depth: 100, situation: "ouverture", players: 2, hero: "BTN" })!.chart.headsUp).toBe(true);
    expect(findChart({ game: "mtt", depth: 5, situation: "ouverture", players: 6, hero: "BTN" })).toBeNull();
  });
});

describe("variance", () => {
  it("retrouve les valeurs théoriques en cash game", () => {
    const result = cashVariance({ winRate: 5, deviation: 90, hands: 100_000 });
    expect(result.expected).toBe(5000);
    // Écart type sur 1 000 blocs : 90 × √1000 ≈ 2 846 bb.
    expect(result.percentiles.p50).toBeGreaterThan(4700);
    expect(result.percentiles.p50).toBeLessThan(5300);
    expect(result.percentiles.p2).toBeGreaterThan(-1300);
    expect(result.percentiles.p2).toBeLessThan(100);
    expect(result.lossProbability).toBeGreaterThan(0.02);
    expect(result.lossProbability).toBeLessThan(0.065);
    expect(riskOfRuin(5, 90, bankrollFor(5, 90, 0.05))).toBeCloseTo(0.05, 6);
    expect(riskOfRuin(-1, 90, 1000)).toBe(1);
  });
  it("garde le retour sur investissement demandé en tournoi", () => {
    for (const size of [2, 6, 9, 45, 180, 1000, 5000]) {
      const shares = payoutShares(size);
      expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      expect(shares[0]).toBeGreaterThanOrEqual(shares[shares.length - 1]);
      expect(outcomeRoi(tournamentOutcomes(size, 0.1))).toBeCloseTo(0.1, 6);
    }
    expect(payoutShares(1000)[0]).toBeGreaterThan(0.1);
    expect(payoutShares(1000)[0]).toBeLessThan(0.2);
    const result = tournamentVariance({ outcomes: tournamentOutcomes(500, 0.2), count: 500 });
    expect(result.expected).toBeCloseTo(100, 6);
    expect(result.lossProbability).toBeGreaterThan(0.12);
    expect(result.lossProbability).toBeLessThan(0.35);
    expect(outcomeRoi(spinOutcomes(0.36))).toBeLessThan(0.03);
    expect(outcomeRoi(spinOutcomes(0.36))).toBeGreaterThan(-0.01);
  });
});
