import { describe, expect, it } from "vitest";
import * as samples from "../../../core/__tests__/samples";
import { buildFrames } from "../../../core/hand/state";
import { parseHistory } from "../../../core/parsers";
import { handToText, seatsAt } from "../replay";

const only = (text: string) => parseHistory(text).hands[0];

describe("rejeu d'une main", () => {
  it("affiche la prime de chaque joueur dans la monnaie du tournoi", () => {
    const bounties = (text: string) => {
      const hand = only(text);
      return seatsAt(hand, buildFrames(hand), 0, false).map((seat) => seat.bounty?.replace(/\s/g, ""));
    };
    expect(bounties(samples.BETCLIC_KO)).toEqual(["2,50€", "1,25€", "1,25€"]);
    expect(bounties(samples.BETCLIC_KO.replace("Buy In: 5.00€", "Buy In: $5.00"))).toEqual(["2,50$", "1,25$", "1,25$"]);
  });

  it("cache les cartes adverses jusqu'à la fin, sauf demande", () => {
    const hand = only(samples.BETCLIC_KO);
    const frames = buildFrames(hand);
    expect(seatsAt(hand, frames, 0, false).map((seat) => typeof seat.cards)).toEqual(["object", "string", "string"]);
    expect(seatsAt(hand, frames, 0, true)[1].cards).toEqual(hand.players[1].cards);
    expect(seatsAt(hand, frames, frames.length - 1, false)[1].cards).toEqual(hand.players[1].cards);
  });

  it("donne un texte à partager sans aucun pseudo adverse", () => {
    const hand = only(samples.BETCLIC_CASH);
    const text = handToText(hand);
    for (const player of hand.players) if (player !== hand.players[hand.hero]) expect(text).not.toContain(player.name);
  });
});
