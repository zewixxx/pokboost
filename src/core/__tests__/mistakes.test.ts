/** Rejouer ses erreurs : lesquelles, dans quel ordre, avec quels bons coups au milieu, et comment noter la réponse. */
import type { DecisionSummary } from "../analysis/leaks";
import type { DecisionRecord } from "../analysis/record";
import { ANALYSIS_VERSION, type DecisionReview, type ReviewOption } from "../analysis/types";
import { optionLabel } from "../analysis/postflop";
import { createRng } from "../rng";
import { clearCut, gradeAnswer, questionLabel, questionOptions, replayable } from "../training/decision";
import { countMistakes, goodSpots, mistakeKey, mistakeQueue, mistakesIn, nextDue, planSeries, SERIES } from "../training/mistakes";
import { emptyMemory, MISTAKE_PREFIX, recordAnswer, type TrainingMemory } from "../training/memory";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const DAY = 86_400_000;

const decision = (handId: string, evLoss: number, extra: Partial<DecisionSummary> = {}): DecisionSummary => ({
  handId,
  sessionId: "s",
  playedAt: new Date(NOW - DAY).toISOString(),
  street: "river",
  position: "BB",
  quality: evLoss > 2 ? "grosse-erreur" : evLoss > 0.4 ? "erreur" : "bon",
  kind: evLoss > 0.4 ? "call-trop-large" : null,
  evLoss,
  solid: true,
  action: "call",
  facingBet: true,
  ...extra,
});
const record = (handId: string, ...decisions: DecisionSummary[]): DecisionRecord => ({ handId, version: ANALYSIS_VERSION, worst: "erreur", evLoss: 0, decisions });
const ids = (list: { handId: string; index: number }[]) => list.map(({ handId, index }) => `${handId}/${index}`);

describe("choix des erreurs", () => {
  it("ne garde que les vraies erreurs, une par main, les plus coûteuses d'abord", () => {
    const records = [
      record("a", decision("a", 0.1), decision("a", 1), decision("a", 5)),
      record("b", decision("b", 3)),
      record("estimee", decision("estimee", 1.2, { solid: false, street: "flop" })),
      record("sure", decision("sure", 1, { street: "flop" })),
      record("vieille", decision("vieille", 4, { playedAt: new Date(NOW - 200 * DAY).toISOString() })),
      { ...record("ancien-moteur", decision("ancien-moteur", 9)), version: ANALYSIS_VERSION - 1 },
    ];
    const mistakes = mistakesIn(records, emptyMemory());
    expect(ids(mistakes)).toEqual(["a/1", "a/2", "b/0", "estimee/0", "sure/0", "vieille/0"]);
    // Une perte ancienne ou seulement estimée passe après une perte récente et calculée du même ordre.
    expect(ids(mistakeQueue(mistakes, NOW))).toEqual(["a/2", "b/0", "vieille/0", "sure/0", "estimee/0"]);
    expect(countMistakes(mistakes, NOW)).toEqual({ due: 0, fresh: 6, learned: 0, total: 6 });
  });

  it("varie les fuites : au-delà de trois erreurs du même genre, les autres passent devant", () => {
    const records = [1, 2, 3, 4, 5].map((i) => record(`h${i}`, decision(`h${i}`, 10 - i)));
    records.push(record("autre", decision("autre", 0.6, { street: "flop", kind: "mise-manquee", action: "check", facingBet: false })));
    const mistakes = mistakesIn(records, emptyMemory());
    expect(ids(mistakeQueue(mistakes, NOW))).toEqual(["h1/0", "h2/0", "h3/0", "autre/0", "h4/0", "h5/0"]);
    expect(ids(mistakesIn(records, emptyMemory(), mistakes[0].leakId))).toEqual(["h1/0", "h2/0", "h3/0", "h4/0", "h5/0"]);
  });

  it("repose d'abord ce qui est dû, oublie ce qui est acquis, et annonce la prochaine révision", () => {
    let memory: TrainingMemory = emptyMemory();
    const play = (handId: string, good: boolean, at: number) => (memory = recordAnswer(memory, { item: mistakeKey(handId, 0), topic: "erreurs", good, now: at, day: "2026-12-17" }));
    play("rate", false, NOW - 60 * 60_000);
    play("reussi", true, NOW - 60_000);
    for (let i = 5; i > 0; i--) play("acquis", true, NOW - i * 30 * DAY);
    const records = ["rate", "reussi", "acquis", "neuf"].map((id) => record(id, decision(id, 2)));
    const mistakes = mistakesIn(records, memory);
    // Raté il y a une heure : dû. Réussi à l'instant : demain. Acquis : jamais.
    expect(ids(mistakeQueue(mistakes, NOW))).toEqual(["rate/0", "neuf/0"]);
    expect(countMistakes(mistakes, NOW)).toEqual({ due: 1, fresh: 1, learned: 1, total: 4 });
    const next = nextDue(mistakesIn([records[1]], memory))! - NOW;
    expect(next).toBeGreaterThan(DAY * 0.9);
    expect(next).toBeLessThanOrEqual(DAY);
    expect(nextDue(mistakesIn([records[3]], memory))).toBeNull();
    expect(memory.days["2026-12-17"].mistakes).toBe(7);
  });

  it("donne à chaque erreur une clé à part des questions préflop", () => {
    expect(mistakeKey("winamax-12", 3)).toBe(`${MISTAKE_PREFIX}winamax-12@3`);
    // La révision préflop lit les clés « tableau:main » : celles-ci ne doivent jamais lui ressembler.
    expect(mistakeKey("h:7", 3)).not.toMatch(/^.+:\d+$/);
  });
});

describe("bons coups glissés dans la série", () => {
  const errors = (count: number) => Array.from({ length: count }, (_, i) => record(`e${i}`, decision(`e${i}`, 40 - i)));
  const strength = () => 0.5;

  it("reprend la même action au même endroit, puis ailleurs à la table, puis sur une autre rue", () => {
    const records = [
      ...errors(2),
      record("paiement-bouton", decision("paiement-bouton", 0, { position: "BTN" })),
      record("paiement", decision("paiement", 0)),
      record("paiement-flop", decision("paiement-flop", 0, { street: "flop" })),
      record("abandon", decision("abandon", 0, { action: "fold" })),
      record("ancien", decision("ancien", 0)),
    ];
    records[records.length - 1].version = ANALYSIS_VERSION - 1;
    expect(ids(goodSpots(records, mistakesIn(records, emptyMemory()), 5, createRng(1), strength))).toEqual(["paiement/0", "paiement-bouton/0", "paiement-flop/0"]);
  });

  it("préfère avant le flop les mains les plus serrées", () => {
    const preflop = { street: "preflop", action: "raise", facingBet: false } as const;
    const rank = new Map(Array.from({ length: 30 }, (_, i) => [`r${i}`, i / 30]));
    const records = [record("e", decision("e", 1, { ...preflop, kind: "entree-trop-large" })), ...[...rank.keys()].map((id) => record(id, decision(id, 0, preflop)))];
    const spots = goodSpots(records, mistakesIn(records, emptyMemory()), 3, createRng(2), (id) => rank.get(id));
    // Les dix relances les plus faibles sur trente, donc jamais les meilleures mains.
    for (const { handId } of spots) expect(rank.get(handId)).toBeGreaterThanOrEqual(20 / 30);
  });

  it("compose dix questions : sept erreurs, trois bons coups, et une erreur pour commencer", () => {
    const good = Array.from({ length: 40 }, (_, i) => record(`g${i}`, decision(`g${i}`, 0)));
    const compose = (count: number) => {
      const records = [...errors(count), ...good];
      return planSeries(records, mistakesIn(records, emptyMemory()), { now: NOW, rng: createRng(count), strength }).order;
    };
    const shape = (order: boolean[]) => [order.filter((isGood) => !isGood).length, order.filter(Boolean).length];
    expect(shape(compose(25))).toEqual([7, 3]);
    expect(compose(25)[0]).toBe(false);
    expect(shape(compose(4))).toEqual([4, 2]);
    expect(shape(compose(1))).toEqual([1, 0]);
    expect(compose(0)).toEqual([]);
    // Sans bon coup comparable, la série se remplit d'erreurs.
    const alone = errors(25);
    expect(planSeries(alone, mistakesIn(alone, emptyMemory()), { now: NOW, rng: createRng(1), strength }).order).toEqual(new Array(SERIES).fill(false));
  });
});

const option = (type: ReviewOption["type"], extra: Partial<ReviewOption> = {}): ReviewOption => ({ type, played: false, ...extra });
const review = (options: ReviewOption[], extra: Partial<DecisionReview> = {}): DecisionReview => ({
  actionIndex: 0, street: "river", quality: "erreur", method: "solveur", confidence: "haute", kind: "call-trop-large", evLoss: 3,
  headline: "", detail: "", options, pot: 20, toCall: 10, stack: 50, equity: 0.4, opponents: 1, ...extra,
});

describe("note d'une réponse", () => {
  it("suit les seuils de l'analyse, et tient ce qui a été joué pour l'erreur", () => {
    const spot = review([option("fold", { ev: 0 }), option("call", { ev: -3, played: true }), option("raise", { to: 40, ev: -0.2 })]);
    const verdict = (type: ReviewOption["type"]) => gradeAnswer(spot, spot.options.find((item) => item.type === type)!).verdict;
    expect([verdict("fold"), verdict("call"), verdict("raise")]).toEqual(["juste", "faux", "juste"]);
    expect(gradeAnswer(spot, option("raise", { to: 60, ev: -0.8 })).verdict).toBe("accepte");
    expect(gradeAnswer(spot, option("raise", { to: 60, ev: -1.5 })).verdict).toBe("faux");
    // Même de peu, l'option jouée reste l'erreur relevée par l'analyse.
    const thin = option("call", { ev: -0.05, played: true });
    expect(gradeAnswer(review([option("fold", { ev: 0 }), thin]), thin).verdict).toBe("faux");
  });

  it("garde la marge d'erreur d'une estimation, pas celle d'un solveur", () => {
    const options = [option("check", { ev: 4 }), option("bet", { to: 10, ev: 2.6, played: true })];
    const other = option("bet", { to: 20, ev: 2.6 });
    expect(gradeAnswer(review(options, { street: "turn", toCall: 0 }), other).verdict).toBe("faux");
    expect(gradeAnswer(review(options, { street: "turn", toCall: 0, method: "estimation" }), other).verdict).toBe("juste");
  });

  it("accepte les fréquences mélangées des tableaux", () => {
    const spot = review([option("fold", { frequency: 0.05, played: true }), option("call", { frequency: 0.3 }), option("raise", { frequency: 0.65 })], { street: "preflop", method: "tableau" });
    expect(spot.options.map((item) => gradeAnswer(spot, item).verdict)).toEqual(["faux", "accepte", "juste"]);
  });
});

describe("question posée", () => {
  it("range les options sans trahir la meilleure, et cache la taille d'une relance préflop déjà jouée", () => {
    const shuffled = review([option("raise", { to: 60, allIn: true, ev: 5 }), option("raise", { to: 24 }), option("call"), option("fold"), option("raise", { to: 12, played: true })]);
    expect(questionOptions(shuffled).map(({ type, to }) => `${type}${to ?? ""}`)).toEqual(["fold", "call", "raise12", "raise24", "raise60"]);
    const open = review([option("fold", { frequency: 1 }), option("raise", { frequency: 0, to: 2.5, played: true })], { street: "preflop", method: "tableau" });
    expect(open.options.map((item) => questionLabel(open, item))).toEqual(["passer", "relancer"]);
    // Un tableau conseille de relancer sans dire combien : pas de « relancer à 0 bb ».
    expect(optionLabel(option("raise", { frequency: 1 }))).toBe("relancer");
    // Entre deux tailles, il faut bien les montrer.
    const size = review([option("raise", { frequency: 1, to: 2.5 }), option("raise", { frequency: 0, to: 9, played: true })], { street: "preflop", kind: "taille", method: "tableau" });
    expect(size.options.map((item) => questionLabel(size, item))).toEqual(["relancer à 2,5 bb", "relancer à 9 bb"]);
    expect(replayable(size)).toBe(true);
  });

  it("écarte une erreur sans autre réponse à choisir, et les bons coups où tout se vaut", () => {
    const call = option("call", { ev: -3, played: true });
    expect(replayable(review([option("fold", { ev: 0 }), call]))).toBe(true);
    expect(replayable(review([option("fold", { ev: 0 }), call], { quality: "correct" }))).toBe(false);
    const good = (fold: number) => review([option("fold", { ev: fold }), option("call", { ev: 3, played: true })], { quality: "bon", kind: null, evLoss: 0 });
    expect(clearCut(good(0))).toBe(true);
    expect(clearCut(good(2.9))).toBe(false);
  });
});
