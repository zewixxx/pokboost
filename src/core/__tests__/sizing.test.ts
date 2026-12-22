import { describe, expect, it } from "vitest";
import { analyzeHand } from "../analysis/analyze";
import { composeHand, type ComposeInput } from "../hand/compose";

const verdict = (input: Omit<ComposeInput, "id">) => {
  const { decisions } = analyzeHand(composeHand({ id: "t", ...input }), {})!;
  const decision = decisions[decisions.length - 1];
  if (process.env.VERBOSE) {
    const options = decision.options.map((o) => `${o.played ? "*" : ""}${o.type}${o.to ? ` ${o.to}` : ""} ${Math.round((o.frequency ?? 0) * 100)} %`);
    console.log(`${input.line} [${Object.values(input.cards ?? {})}] ${input.stack ?? 100} bb → ${decision.quality} −${decision.evLoss} ${decision.kind}\n  ${decision.headline} : ${decision.detail}\n  ${options.join(" | ")}`);
  }
  return decision;
};

describe("taille des relances avant le flop", () => {
  it("ne dit rien des tailles usuelles", () => {
    for (const input of [
      { hero: "BTN", cards: { BTN: "AhTd" }, line: "BTN r2.5" },
      { hero: "BTN", cards: { BTN: "AhTd" }, line: "BTN r3" },
      { hero: "SB", cards: { SB: "AhTd" }, line: "SB r3" },
      { hero: "UTG", cards: { UTG: "AhAd" }, format: "mtt", stack: 50, line: "UTG r2" },
      { hero: "BTN", cards: { BTN: "AhAd" }, line: "CO r2.5, BTN r7.5" },
      { hero: "BB", cards: { BB: "AhAd" }, line: "CO r2.5, BB r11" },
      { hero: "CO", cards: { CO: "AhAd" }, line: "CO r2.5, BB r11, CO r24" },
    ] as Omit<ComposeInput, "id">[]) {
      const decision = verdict(input);
      expect(decision.quality, input.line).toBe("bon");
      expect(decision.kind, input.line).toBeNull();
    }
  });

  it("accepte les tapis habituels", () => {
    for (const input of [
      { hero: "BTN", cards: { BTN: "AhKd" }, format: "mtt", stack: 20, ante: 0.12, line: "CO r2.2, BTN ai" },
      { hero: "CO", cards: { CO: "KhKd" }, line: "CO r2.5, BB r11, CO ai" },
      { hero: "BTN", cards: { BTN: "9h9d" }, format: "mtt", stack: 14, ante: 0.12, line: "BTN ai" },
    ] as Omit<ComposeInput, "id">[])
      expect(verdict(input).quality, input.line).toBe("bon");
  });

  it("chiffre un tapis profond avec une main faible", () => {
    const decision = verdict({ hero: "HJ", cards: { HJ: "3dQd" }, format: "mtt", stack: 65, line: "HJ ai" });
    expect(["erreur", "grosse-erreur"]).toContain(decision.quality);
    expect(decision.evLoss).toBeGreaterThan(1);
    expect(decision.headline).toBe("Tapis trop large");
  });

  it("signale une bonne main mal jouée par sa taille", () => {
    const shove = verdict({ hero: "CO", cards: { CO: "AsAd" }, line: "CO ai" });
    expect(shove.kind).toBe("taille");
    expect(shove.quality).toBe("correct");
    const middle = verdict({ hero: "CO", cards: { CO: "7s7d" }, line: "CO ai" });
    expect(["erreur", "grosse-erreur"]).toContain(middle.quality);
    const big = verdict({ hero: "CO", cards: { CO: "AsAd" }, line: "CO r12" });
    expect(big.kind).toBe("taille");
    expect(big.evLoss).toBeGreaterThan(0.4);
    const small = verdict({ hero: "BB", cards: { BB: "AsAd" }, line: "CO r3, BB r6" });
    expect(small.headline).toContain("trop petite");
    // L'option conseillée porte la taille usuelle, celle qui a été jouée reste visible.
    expect(big.options.filter((option) => option.type === "raise").map((option) => [option.to, option.played])).toEqual([[2.5, false], [12, true]]);
  });
});
