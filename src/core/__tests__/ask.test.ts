/** La barre Boost : comprendre la question, puis répondre juste. */
import { describe, expect, it } from "vitest";
import { chancesOf, chartsForQuestion, mainAction, priceOf } from "../ask/answers";
import { understand, type Question } from "../ask/understand";
import { cardsToString } from "../cards";
import { CLASS_NAME, classIndex } from "../combos";

const names = (hands: number[]) => hands.map((id) => CLASS_NAME[id]);
const ask = <K extends Question["kind"]>(text: string, kind: K): Extract<Question, { kind: K }> => {
  const question = understand(text);
  expect(question?.kind, text).toBe(kind);
  return question as Extract<Question, { kind: K }>;
};

describe("comprendre", () => {
  it.each([
    ["AK contre QQ", ["AK", "QQ"], ""],
    ["aks vs 22+", ["AKs", "22+"], ""],
    ["as roi contre dames", ["AK", "QQ"], ""],
    ["As-roi assortis face à une paire de valets ?", ["AKs", "JJ"], ""],
    ["les as contre rois", ["AA", "KK"], ""],
    ["AhKh vs QsQd sur Th9h2s", ["AhKh", "QsQd"], "Th9h2s"],
    ["A♥K♥ contre Q♠Q♦", ["AhKh", "QsQd"], ""],
    ["10h9h vs AA flop 10s 8d 2c", ["Th9h", "AA"], "Ts8d2c"],
    ["99 contre top 15 %", ["99", "15%"], ""],
    ["72o vs n'importe quoi", ["72o", "random"], ""],
    ["AA vs KK vs QQ", ["AA", "KK", "QQ"], ""],
    ["A10s contre KJo", ["ATs", "KJo"], ""],
  ])("équité : %s", (text, sides, board) => {
    const question = ask(text, "equite");
    expect(question.sides).toEqual(sides);
    expect(cardsToString(question.board)).toBe(board);
  });

  it.each([
    ["pot 30 mise 15", 30, 15],
    ["Pot de 12,5 bb, il mise 4 bb", 12.5, 4],
    ["mise 50 dans 100", 100, 50],
    ["miser 20 pot 60", 60, 20],
    ["payer 10 pour 40", 30, 10],
    ["mise 2/3 pot", 1, 2 / 3],
    ["75 % du pot", 1, 0.75],
    ["mise demi-pot", 1, 0.5],
    ["miser le pot", 1, 1],
  ])("cotes : %s", (text, pot, bet) => {
    const question = ask(text, "cotes");
    expect(question.pot).toBeCloseTo(pot);
    expect(question.bet).toBeCloseTo(bet);
  });

  it.each([["9 outs", 9, 2], ["tirage couleur", 9, 2], ["tirage quinte au flop", 8, 2], ["ventral à la turn", 4, 1], ["15 outs turn", 15, 1], ["tirage couleur et quinte", 15, 2]])("outs : %s", (text, outs, toCome) => {
    expect(ask(text, "outs")).toMatchObject({ outs, toCome });
  });

  it.each([
    ["A9s utg", ["A9s"], "UTG", null],
    ["KTo au bouton", ["KTo"], "BTN", null],
    ["AQo bb contre bouton", ["AQo"], "BB", "BTN"],
    ["AQo face au cutoff", ["AQo"], "BB", "CO"],
    ["AK", ["AKs", "AKo"], null, null],
    ["87 sb", ["87s", "87o"], "SB", null],
    ["77 cutoff 40bb tournoi", ["77"], "CO", null],
  ])("préflop : %s", (text, hands, hero, villain) => {
    const question = ask(text, "preflop");
    expect(names(question.hands)).toEqual(hands);
    expect(question).toMatchObject({ hero, villain });
  });

  it("tapis ou passe", () => {
    expect(ask("K8s 10 bb petite blinde", "tapis")).toMatchObject({ hands: [classIndex("K8s")], stack: 10, hero: "SB", villain: null });
    expect(ask("12bb A7o", "tapis")).toMatchObject({ stack: 12, hero: null });
    expect(ask("A9s 8bb bb contre btn", "tapis")).toMatchObject({ stack: 8, hero: "BB", villain: "BTN" });
    expect(ask("A9s 25bb co", "preflop")).toMatchObject({ stack: 25, hero: "CO" });
  });

  it("range seule et rapport tapis pot", () => {
    expect(ask("22+ A9s+ KQo", "range").notation).toBe("22+ A9s+ KQo");
    expect(ask("top 20 %", "range").notation).toBe("20%");
    expect(ask("spr 90 12", "spr")).toMatchObject({ stack: 90, pot: 12 });
    expect(ask("tapis 60 pot 20", "spr")).toMatchObject({ stack: 60, pot: 20 });
  });

  it.each(["", "a", "équité", "c-bet", "ta range", "tableaux", "comment jouer le bouton", "statistiques", "3-bet", "leçon sur les blindes", "tas", "journal du 12", "as"])("laisse la recherche faire : « %s »", (text) => {
    expect(understand(text)).toBeNull();
  });
});

describe("répondre", () => {
  it("prix d'une mise de la moitié du pot", () => {
    const price = priceOf(30, 15);
    expect(price.needed).toBeCloseTo(0.25);
    expect(price.ratio).toBeCloseTo(3);
    expect(price.defence).toBeCloseTo(2 / 3);
    expect(price.bluff).toBeCloseTo(1 / 3);
  });

  it("tirage couleur : 19 % à la prochaine carte, 35 % d'ici la river", () => {
    const { next, byRiver, last } = chancesOf(9);
    expect(next).toBeCloseTo(0.1915, 3);
    expect(byRiver).toBeCloseTo(0.3497, 3);
    expect(last).toBeCloseTo(0.1957, 3);
  });

  const advice = (text: string, usual: "cash" | "mtt" | "spin" = "cash") => {
    const question = ask(text, "preflop");
    return chartsForQuestion(question, usual).map(({ position, chart }) => `${position} ${mainAction(chart, question.hands[0]).action}`);
  };

  it("lit le bon tableau", () => {
    expect(advice("AA utg")).toEqual(["UTG raise"]);
    expect(advice("72o utg")).toEqual(["UTG fold"]);
    expect(advice("K9s bouton")).toEqual(["BTN raise"]);
    expect(advice("AA bb contre btn")).toEqual(["BB raise"]);
  });

  it("sans position, montre toutes les ouvertures, du premier de parole à la petite blinde", () => {
    expect(advice("AA")).toEqual(["UTG raise", "HJ raise", "CO raise", "BTN raise", "SB raise"]);
    expect(advice("AA spin").length).toBeGreaterThan(0);
  });

  it("face à un 3-bet, un tableau existe pour chaque position", () => {
    for (const seat of ["utg", "co", "bouton"]) expect(advice(`QQ ${seat} face à un 3-bet`), seat).toHaveLength(1);
  });
});
