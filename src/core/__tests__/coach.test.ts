import { describe, expect, it } from "vitest";
import { analyzeHand } from "../analysis/analyze";
import { factsOf, isFaithful, promptFor } from "../coach/rewrite";
import { composeHand } from "../hand/compose";

const hand = composeHand({ id: "t", hero: "BB", cards: { BB: "9h8h" }, line: "BTN r2.5, BB c | Ts7d2c: BB x, BTN b1.8, BB c | 5h: BB x, BTN x | 3s: BB x, BTN b4, BB c" });
const review = analyzeHand(hand, {})!.decisions.at(-1)!;
const facts = factsOf(hand, review);

describe("reformulation par un modèle local", () => {
  it("donne les faits utiles, sans aucun pseudo", () => {
    expect(facts).toContain("9♥8♥");
    expect(facts).toContain("Verdict :");
    const named = { ...hand, players: hand.players.map((player) => ({ ...player, name: `pseudo-${player.seat}` })) };
    expect(factsOf(named, review)).not.toContain("pseudo-");
    expect(promptFor(facts)).toContain(facts);
  });

  it("accepte une explication fidèle", () => {
    expect(isFaithful("Tu paies la mise avec une main qui ne bat presque rien. Les mains qui misent ici sont meilleures que la tienne : passer est le bon choix.", facts)).toBe(true);
  });

  it("refuse un chiffre ou une carte inventés, une langue étrangère, une réponse vide", () => {
    expect(isFaithful("Tu as 83,7 % de chances de gagner avec cette main, donc tu peux payer sans crainte pour le pot.", facts)).toBe(false);
    expect(isFaithful("Avec l'A♠ dans ta main, tu bloques la couleur de ton adversaire et tu peux payer pour le pot.", facts)).toBe(false);
    expect(isFaithful("You should fold this hand because your opponent is betting strong hands on the river most of the time.", facts)).toBe(false);
    expect(isFaithful("Passe.", facts)).toBe(false);
  });
});
