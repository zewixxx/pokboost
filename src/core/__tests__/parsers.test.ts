import { describe, expect, it } from "vitest";
import { cardsToString } from "../cards";
import { balanceGap } from "../hand/build";
import { buildFrames, stateBefore, toCall } from "../hand/state";
import { decodeText, parseHistory } from "../parsers";
import { parseAmount, parseDate } from "../parsers/common";
import * as samples from "./samples";

const only = (text: string) => {
  const output = parseHistory(text);
  expect(output.issues).toEqual([]);
  expect(output.hands).toHaveLength(1);
  return output.hands[0];
};
const player = (hand: ReturnType<typeof only>, name: string) => hand.players.findIndex((p) => p.name === name);

describe("montants et dates", () => {
  it("lit les séparateurs de milliers et les décimales", () => {
    expect(parseAmount("1,405")).toBe(1405);
    expect(parseAmount("37,540")).toBe(37540);
    expect(parseAmount("0.05€")).toBe(0.05);
    expect(parseAmount("12,35 €")).toBe(12.35);
    expect(parseAmount("$1,234.50")).toBe(1234.5);
    expect(parseAmount("1.234,56€")).toBe(1234.56);
    expect(parseAmount("€5.10,")).toBe(5.1);
  });
  it("convertit les fuseaux des rooms", () => {
    expect(parseDate("2026/04/13 21:03:34 CET")).toBe("2026-04-13T19:03:34.000Z");
    expect(parseDate("2026/01/10 20:15:01 ET")).toBe("2026-01-11T01:15:01.000Z");
    expect(parseDate("2026/04/17 10:12:30 UTC")).toBe("2026-04-17T10:12:30.000Z");
  });
  it("retombe sur Windows-1252 pour les vieux fichiers", () => {
    expect(decodeText(new Uint8Array([0x35, 0x80]))).toBe("5€");
    expect(decodeText(new TextEncoder().encode("5€"))).toBe("5€");
  });
});

describe("Winamax", () => {
  it("lit un tournoi à primes, la mise non suivie étant déduite", () => {
    const hand = only(samples.WINAMAX_PKO);
    expect(hand.room).toBe("winamax");
    expect(hand.format).toBe("mtt");
    expect(hand.knockout).toBe(true);
    expect(hand.buyIn).toBe(5);
    expect(hand.players.map((p) => p.position)).toEqual(["HJ", "CO", "BTN", "SB", "BB"]);
    expect(hand.players[1]).toMatchObject({ name: "Bob le grand", stack: 45, bounty: 4.5 });
    expect(cardsToString(hand.players[1].cards!)).toBe("QdKh");
    expect(hand.hero).toBe(2);
    expect(cardsToString(hand.board)).toBe("Kc7d2s9h3c");
    // Bob a 1 000 jetons de plus que le héros : ils lui reviennent.
    expect(hand.returned[1]).toBe(5);
    expect(hand.net[2]).toBeCloseTo((16375 - 8000) / 200, 3);
    expect(balanceGap(hand)).toBeCloseTo(0, 3);
    expect(hand.actions[hand.actions.length - 1]).toMatchObject({ type: "call", allIn: true });
  });

  it("lit le cash game Go Fast, rake compris", () => {
    const hand = only(samples.WINAMAX_CASH);
    expect(hand.format).toBe("cash");
    expect(hand.currency).toBe("€");
    expect(hand.sessionName).toBe("Cash NL10");
    expect(hand.players.map((p) => p.position)).toEqual(["SB", "BB", "BTN"]);
    expect(hand.rake).toBeCloseTo(0.4, 3);
    expect(hand.net[player(hand, "Heros")]).toBeCloseTo((1.96 - 1.35) / 0.1, 2);
    expect(balanceGap(hand)).toBeCloseTo(0, 1);
  });

  it("lit les Expresso et place le bouton en petite blinde en duel", () => {
    const hand = only(samples.WINAMAX_EXPRESSO);
    expect(hand.format).toBe("spin");
    expect(hand.players.map((p) => p.position)).toEqual(["BTN", "BB"]);
    expect(hand.net[1]).toBeCloseTo(2, 3);
  });

  it("lit le résumé d'un tournoi, prime comprise", () => {
    const { results } = parseHistory(samples.WINAMAX_SUMMARY);
    expect(results[0]).toMatchObject({ buyIn: 5, entrants: 1265, place: 93, prize: 8.12, bounties: 4.5 });
  });

  it("explique pourquoi une main est refusée sans bloquer les autres", () => {
    const output = parseHistory(`${samples.WINAMAX_OMAHA}\n\n${samples.WINAMAX_CASH}`);
    expect(output.hands).toHaveLength(1);
    expect(output.issues[0]).toMatchObject({ code: "variante", handId: "123-4-5" });
    expect(output.issues[0].hint).toContain("No Limit");
  });
});

describe("PokerStars et GGPoker", () => {
  it("lit un tournoi KO PokerStars avec un joueur absent", () => {
    const hand = only(samples.STARS_KO);
    expect(hand.room).toBe("pokerstars");
    expect(hand.level).toBe("9");
    expect(hand.buyIn).toBe(5);
    expect(hand.players).toHaveLength(6);
    expect(hand.players.map((p) => p.position)).toEqual(["UTG", "HJ", "CO", "BTN", "SB", "BB"]);
    expect(hand.returned[player(hand, "Heros")]).toBe(5);
    expect(cardsToString(hand.players[player(hand, "Mia")].cards!)).toBe("Ad8c");
    expect(balanceGap(hand)).toBeCloseTo(0, 3);
  });

  it("lit une main Zoom en dollars", () => {
    const hand = only(samples.STARS_ZOOM);
    expect(hand.sessionName).toBe("Cash NL2");
    expect(hand.net[player(hand, "Heros")]).toBeCloseTo((0.64 - 0.33) / 0.02, 2);
    expect(balanceGap(hand)).toBeCloseTo(0, 2);
  });

  it("lit GGPoker : milliers, ante dans l'en-tête, prélèvements annexes", () => {
    const mtt = only(samples.GG_MTT);
    expect(mtt.ante).toBeCloseTo(0.15, 3);
    expect(mtt.sessionName).toBe("$3 Mystery Bounty");
    expect(mtt.net[mtt.hero]).toBeCloseTo((37540 - 18250) / 800, 2);
    expect(balanceGap(mtt)).toBeCloseTo(0, 2);
    const cash = only(samples.GG_CASH);
    expect(cash.rake).toBeCloseTo(0.3, 3);
    expect(cash.net[cash.hero]).toBeCloseTo(2.7, 2);
    expect(balanceGap(cash)).toBeCloseTo(0, 2);
  });

  it("signale les historiques PokerStars en français", () => {
    const output = parseHistory("Main PokerStars n° 123 : Tournoi n° 456");
    expect(output.issues[0].code).toBe("langue");
  });
});

describe("PartyPoker", () => {
  it("lit un tournoi et retrouve les gains dans le résumé", () => {
    const hand = only(samples.PARTY_MTT);
    expect(hand.players.map((p) => p.position)).toEqual(["BB", "BTN", "SB"]);
    expect(hand.net[hand.hero]).toBeCloseTo((27155 - 13360) / 700, 2);
    expect(cardsToString(hand.players[0].cards!)).toBe("KdKh");
    expect(balanceGap(hand)).toBeCloseTo(0, 1);
  });
});

// Les apostrophes venues des fichiers sont écrites \u0027 : la typographie de l'application ne doit pas y toucher.
describe("réseau iPoker (PMU, PartyPoker.fr, Bwin…)", () => {
  const read = (text: string) => parseHistory(text);
  const actionsOf = (hand: ReturnType<typeof only>) => hand.actions.map((a) => `${hand.players[a.player].name} ${a.type} ${a.to}`);

  it("lit une table de cash game, même si la dernière main est encore en cours d'écriture", () => {
    const { room, hands, issues } = read(samples.IPOKER_CASH);
    expect(room).toBe("ipoker");
    expect(issues).toMatchObject([{ code: "incomplete", handId: "12000000003" }]);
    expect(hands.map((hand) => hand.id)).toEqual(["ipoker-12000000001", "ipoker-12000000002"]);
    const [hand] = hands;
    expect(hand).toMatchObject({ format: "cash", currency: "€", sessionName: "Cash NL5", tableSize: 6 });
    expect(hand.playedAt).toBe(new Date(2026, 9, 1, 20, 15, 2).toISOString());
    expect(hand.players.map((p) => `${p.name} ${p.position}`)).toEqual(["Lia CO", "Max BTN", "Zoé SB", "Heros BB", "O\u0027Neil & co UTG", "Tom HJ"]);
    expect(cardsToString(hand.board)).toBe("7hKd2cKsTh");
    expect(cardsToString(hand.players[hand.hero].cards!)).toBe("AsAh");
    expect(cardsToString(hand.players[4].cards!)).toBe("TdTc");
    // Le tapis (type 7) est ici une relance ; les actions écrites dans le désordre sont remises en ordre.
    expect(actionsOf(hand)).toEqual(["O\u0027Neil & co raise 3", "Tom fold 0", "Lia fold 0", "Max call 3", "Zoé fold 0.4", "Heros raise 13", "O\u0027Neil & co raise 47", "Max fold 3", "Heros call 47"]);
    expect(hand.actions[6].allIn).toBe(true);
    expect(hand.rake).toBeCloseTo(4.8, 3);
    expect(hand.net[hand.hero]).toBeCloseTo((4.63 - 2.35) / 0.05, 3);
    expect(balanceGap(hand)).toBeCloseTo(0, 3);
  });

  it("rend la mise non suivie et retrouve le prélèvement quand le fichier ne les donne pas", () => {
    // Avant la version 20 du logiciel, la mise rendue était comptée dans le gain.
    const older = samples.IPOKER_CASH.replace("26.7.1.32", "17.1.2.9").replace('win="0,71€"', 'win="1,21€"');
    for (const [text, returned] of [[samples.IPOKER_CASH, 10], [older, 0]] as const) {
      const hand = read(text).hands[1];
      expect(hand.returned[hand.hero]).toBeCloseTo(returned, 3);
      expect(hand.rake).toBeCloseTo(0.8, 3);
      expect(hand.net[hand.hero]).toBeCloseTo((0.71 + 0.5 - 0.85) / 0.05, 3);
      expect(balanceGap(hand)).toBeCloseTo(0, 3);
    }
  });

  it("lit un Twister et son résultat, que la mise rendue soit comptée dans le gain ou à part", () => {
    for (const text of [samples.IPOKER_TWISTER, samples.IPOKER_TWISTER.replace('win="830"', 'win="650"')]) {
      const { hands, results, issues } = read(text);
      expect(issues).toEqual([]);
      expect(results).toMatchObject([{ sessionId: "ipoker-t-825000001", name: "Twister 2€", format: "spin", buyIn: 2, place: 1, prize: 4, currency: "€" }]);
      const [hand] = hands;
      expect(hand).toMatchObject({ format: "spin", sessionId: "ipoker-t-825000001", buyIn: 2, bigBlind: 20, tableSize: 3, currency: "" });
      expect(hand.players.map((p) => `${p.name} ${p.position} ${p.stack}`)).toEqual(["Heros BTN 25", "Ana SB 59", "Bob BB 16"]);
      expect(hand.net[hand.hero]).toBeCloseTo(330 / 20, 3);
      expect(balanceGap(hand)).toBeCloseTo(0, 3);
    }
  });

  it("reconnaît la vraie grosse blinde quand un joueur arrive, et la part morte de sa mise", () => {
    const post = `<action no="2" player="Heros" sum="0,05€" type="2"/>`;
    const text = samples.IPOKER_CASH.replace(post, `<action no="2" player="Tom" sum="0,07€" type="2"/>\n   ${post.replace('no="2"', 'no="2.5"')}`);
    const hand = read(text).hands[0];
    expect(hand.bigBlind).toBe(0.05);
    expect(hand.players[hand.hero].position).toBe("BB");
    expect(hand.posts.map(({ player: index, kind, amount }) => `${hand.players[index].name} ${kind} ${amount}`)).toEqual(["Zoé sb 0.4", "Tom ante 0.4", "Tom extra 1", "Heros bb 1"]);
  });

  it("laisse un écart visible plutôt que d'inventer un prélèvement", () => {
    const hand = read(samples.IPOKER_CASH.replace('win="0,71€"', 'win="0,20€"')).hands[1];
    expect(hand.rake).toBe(0);
    expect(Math.abs(balanceGap(hand))).toBeGreaterThan(5);
  });

  it("écarte les autres variantes et les mains jouées sans le héros", () => {
    const omaha = read(samples.IPOKER_CASH.replace("Holdem NL", "Omaha PL"));
    expect(omaha.hands).toEqual([]);
    expect(omaha.issues[0]).toMatchObject({ code: "variante", message: expect.stringContaining("Omaha PL") });
    expect(read(samples.IPOKER_CASH.replace("Holdem NL", "Six Plus Holdem NL")).hands).toEqual([]);
    expect(read(samples.IPOKER_CASH.replace("SA HA", "X X")).hands[0].hero).toBe(-1);
  });
});

describe("Betclic", () => {
  it("lit le cash game, la mise non suivie étant comprise dans le gain", () => {
    const { room, hands, issues } = parseHistory(samples.BETCLIC_CASH.replace(/\n/g, "\r\n"));
    expect(room).toBe("betclic");
    expect(issues).toEqual([]);
    expect(hands).toHaveLength(2);
    expect(hands[0]).toMatchObject({ format: "cash", sessionName: "Cash NL10", tableSize: 6, currency: "€", playedAt: "2026-10-03T19:30:05.000Z" });
    expect(hands[0].players.map((p) => `${p.name} ${p.position}`)).toEqual(["Léa du 13 BB", "Heros BTN", "Noé SB"]);
    expect(hands[0].rake).toBeCloseTo(2, 3);
    expect(hands[0].net[hands[0].hero]).toBeCloseTo((3.85 - 2) / 0.1, 3);
    expect(cardsToString(hands[0].players[0].cards!)).toBe("7h8h");
    expect(cardsToString(hands[0].board)).toBe("Ah7d2s9cTc");
    expect(hands[1].net[player(hands[1], "Noé")]).toBeCloseTo(1.5, 3);
    for (const hand of hands) expect(balanceGap(hand)).toBeCloseTo(0, 3);
  });

  it("lit un tournoi à primes, son classement et ses gains", () => {
    const { hands, results, issues } = parseHistory(samples.BETCLIC_KO);
    expect(issues).toEqual([]);
    expect(results).toMatchObject([{ sessionId: "betclic-t-01K6000000000000000000TOUR", name: "LE DEFI", format: "mtt", buyIn: 5, place: 12, prize: 9.4, bounties: 1.25, currency: "€" }]);
    const [first, last] = hands;
    expect(first).toMatchObject({ knockout: true, buyIn: 5, ante: 0.125, bigBlind: 800 });
    expect(first.players[first.hero].bounty).toBe(2.5);
    expect(first.net[first.hero]).toBeCloseTo((8100 - 3600) / 800, 3);
    // En duel, la petite blinde est au bouton.
    expect(last.players.map((p) => p.position)).toEqual(["BTN", "BB"]);
    expect(last.net[last.hero]).toBeCloseTo(-15600 / 800, 3);
    for (const hand of hands) expect(balanceGap(hand)).toBeCloseTo(0, 3);
  });
});

describe("Unibet", () => {
  it("lit le cash game et reconnaît le héros à sa marque", () => {
    const hand = only(samples.UNIBET_CASH);
    expect(hand).toMatchObject({ room: "unibet", format: "cash", sessionName: "Cash NL10", tableSize: 6, currency: "€", playedAt: "2026-10-05T18:05:10.000Z" });
    expect(hand.players.map((p) => `${p.name} ${p.position}`)).toEqual(["Ana SB", "Heros BB", "Kim BTN"]);
    expect(cardsToString(hand.players[hand.hero].cards!)).toBe("KsKd");
    expect(cardsToString(hand.board)).toBe("Kh7s2d9c3h");
    expect(hand.net[hand.hero]).toBeCloseTo(54.5, 3);
    expect(hand.rake).toBeCloseTo(6, 3);
    expect(balanceGap(hand)).toBeCloseTo(0, 3);
  });

  it("compte comme un paiement la relance d'un adversaire à tapis, que l'excédent soit rendu à part ou compris dans le gain", () => {
    const inside = samples.UNIBET_CASH.replace(/^Uncalled.*\n/m, "").replace("wins €11.45", "wins €15.45");
    for (const text of [samples.UNIBET_CASH, inside]) {
      const hand = only(text);
      expect(hand.actions.at(-1)).toMatchObject({ player: hand.hero, type: "call", amount: 41, to: 51, allIn: false });
      expect(hand.returned[hand.hero]).toBeCloseTo(0, 3);
      expect(hand.collected[hand.hero]).toBeCloseTo(114.5, 3);
      expect(hand.net[hand.hero]).toBeCloseTo(54.5, 3);
      expect(balanceGap(hand)).toBeCloseTo(0, 3);
    }
  });

  it("lit un Spin, son classement et ses gains", () => {
    const { hands, results, issues } = parseHistory(samples.UNIBET_SPIN);
    expect(issues).toEqual([]);
    expect(results).toMatchObject([{ sessionId: "unibet-t-70000001", format: "spin", buyIn: 10, place: 1, prize: 30, bounties: 0.5 }]);
    expect(hands[0].players.map((p) => p.position)).toEqual(["BTN", "BB"]);
    expect(hands[0].net[hands[0].hero]).toBeCloseTo(26, 3);
    expect(balanceGap(hands[0])).toBeCloseTo(0, 3);
  });

  it("écarte l'Omaha", () => {
    expect(parseHistory(samples.UNIBET_CASH.replace("No Limit Hold\u0027Em", "Pot Limit Omaha")).issues[0]).toMatchObject({ code: "variante" });
  });
});

describe("rejeu", () => {
  it("reconstruit le pot et la mise à payer avant chaque décision", () => {
    const hand = only(samples.STARS_KO);
    const heroActions = hand.actions.flatMap((a, i) => (a.player === hand.hero ? [i] : []));
    const first = stateBefore(hand, heroActions[0]);
    expect(first.pot).toBeCloseTo((6 * 60 + 300 + 600 + 1200) / 600, 3);
    expect(toCall(first, hand.hero)).toBe(2);
    const flop = stateBefore(hand, heroActions[1]);
    expect(flop.street).toBe("flop");
    expect(flop.board).toHaveLength(3);
    expect(flop.pot).toBeCloseTo((6 * 60 + 300 + 600 + 9000) / 600, 3);
  });

  it("montre les cartes tombées après un tapis payé", () => {
    const frames = buildFrames(only(samples.WINAMAX_PKO));
    expect(frames.filter((f) => f.kind === "deal").map((f) => f.state.street)).toEqual(["flop", "turn", "river"]);
    expect(frames[frames.length - 1].kind).toBe("end");
  });
});
