import { describe, expect, it } from "vitest";
import { cardToString, parseCard, parseCards } from "../cards";
import { CLASS_COMBOS, CLASS_NAME, COMBO_CLASS, COMBO_HIGH, COMBO_LOW, classIndex, comboIndex } from "../combos";
import { describeScore, evaluate } from "../evaluator";
import { classRange, formatClassRange, formatComboRange, parseRange, rangeFraction } from "../range";
import { createRng, shuffle } from "../rng";

const score = (text: string) => evaluate(parseCards(text));

/** Évaluateur naïf (21 sous-mains de 5 cartes) pour contrôler la version rapide. */
function slowScore(cards: number[]): number {
  let best = 0;
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++) {
      const five = cards.filter((_, k) => k !== i && k !== j);
      const ranks = five.map((c) => c >> 2).sort((a, b) => b - a);
      const counts = [...new Set(ranks)]
        .map((rank) => ({ rank, count: ranks.filter((r) => r === rank).length }))
        .sort((a, b) => b.count - a.count || b.rank - a.rank);
      const flush = five.every((c) => (c & 3) === (five[0] & 3));
      const distinct = [...new Set(ranks)];
      let straight = -1;
      if (distinct.length === 5) {
        if (ranks[0] - ranks[4] === 4) straight = ranks[0];
        else if (ranks.join() === "12,3,2,1,0") straight = 3;
      }
      const shape = counts.map((c) => c.count).join("");
      let category: number;
      let keys = counts.map((c) => c.rank);
      if (straight >= 0 && flush) [category, keys] = [8, [straight]];
      else if (shape === "41") category = 7;
      else if (shape === "32") category = 6;
      else if (flush) category = 5;
      else if (straight >= 0) [category, keys] = [4, [straight]];
      else if (shape === "311") category = 3;
      else if (shape === "221") category = 2;
      else if (shape === "2111") category = 1;
      else category = 0;
      let value = category;
      for (let k = 0; k < 5; k++) value = value * 16 + (keys[k] ?? 0);
      best = Math.max(best, value);
    }
  return best;
}

describe("cartes", () => {
  it("lit et réécrit les cartes", () => {
    expect(cardToString(parseCard("Ah"))).toBe("Ah");
    expect(parseCard("10d")).toBe(parseCard("Td"));
    expect(parseCards("AhKd 10c").map(cardToString)).toEqual(["Ah", "Kd", "Tc"]);
    expect(parseCard("1x")).toBe(-1);
  });
});

describe("évaluateur", () => {
  it("classe les mains dans le bon ordre", () => {
    const ordered = [
      "2s4h6d8cTsJhAd", // hauteur
      "2s2h6d8cTsJhAd", // paire
      "2s2h6d6cTsJhAd", // deux paires
      "2s2h2d6cTsJhAd", // brelan
      "As2h3d4c5sJhJd", // roue
      "2s3h4d5c6sJhAd", // quinte au 6
      "2s5s7s9sJs3hAd", // couleur
      "2s2h2d6c6sJhAd", // full
      "2s2h2d2c6sJhAd", // carré
      "2s3s4s5s6sJhAd", // quinte flush
    ].map(score);
    expect([...ordered].sort((a, b) => a - b)).toEqual(ordered);
  });

  it("choisit les bons kickers", () => {
    expect(score("AhAdKcQsJd2h3c")).toBeGreaterThan(score("AsAcKdQhTd2s3d"));
    expect(score("AhAdKcKsJd2h3c")).toBeGreaterThan(score("AhAdKcKsTd2h3c"));
    expect(score("AhAdKcKsQdQh3c")).toBe(score("AhAdKcKsQd2h3c"));
    expect(score("AhAdAcKsKdQhQc")).toBe(score("AhAdAcKsKd2h3c"));
  });

  it("donne le même classement qu'un évaluateur naïf", () => {
    const rng = createRng(7);
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 0; i < 1500; i++) {
      shuffle(rng, deck);
      const a = deck.slice(0, 7);
      const b = [...deck.slice(0, 5), ...deck.slice(7, 9)];
      expect(Math.sign(evaluate(a) - evaluate(b))).toBe(Math.sign(slowScore(a) - slowScore(b)));
    }
  });

  it("nomme les mains en français", () => {
    expect(describeScore(score("AhAdKcKsQdQh3c"))).toBe("Double paire As et Rois");
    expect(describeScore(score("2s2h2d6c6sJhAd"))).toBe("Full aux 2 par les 6");
    expect(describeScore(score("2s5s7s9sQs3hAd"))).toBe("Couleur à la Dame");
    expect(describeScore(score("TsJsQsKsAs3hAd"))).toBe("Quinte flush royale");
  });
});

describe("combinaisons et ranges", () => {
  it("range chaque combinaison dans la bonne classe", () => {
    const counts = new Array(169).fill(0);
    for (let i = 0; i < 1326; i++) {
      counts[COMBO_CLASS[i]]++;
      expect(comboIndex(COMBO_LOW[i], COMBO_HIGH[i])).toBe(i);
    }
    expect(counts).toEqual(Array.from(CLASS_COMBOS));
    expect(CLASS_NAME[classIndex("72o")]).toBe("72o");
  });

  it("comprend la notation habituelle", () => {
    const { range, errors } = parseRange("22+, A2s+, KTo+, 54s-87s, A5o:0.5, AhKd");
    expect(errors).toEqual([]);
    // 78 + 48 + 36 + 16 + 6 + 1
    expect(rangeFraction(range) * 1326).toBeCloseTo(185, 3);
    expect(parseRange("AKz, TT+").errors).toEqual(["AKz"]);
    expect(rangeFraction(parseRange("AK").range) * 1326).toBe(16);
  });

  it("réécrit une range sous forme compacte, et la relit à l'identique", () => {
    const text = "77+, A5s-A2s, KTs+, AQo+, 87s:0.5";
    const range = classRange(text);
    const written = formatClassRange(range);
    expect(written).toBe("77+, A5s-A2s, KTs+, 87s:0.5, AQo+");
    expect(Array.from(classRange(written))).toEqual(Array.from(range));
  });

  it("détaille les combinaisons isolées", () => {
    const { range } = parseRange("QQ, AhKh");
    expect(formatComboRange(range)).toBe("QQ, AhKh");
  });
});
