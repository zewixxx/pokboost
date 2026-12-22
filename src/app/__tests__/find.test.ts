import { describe, expect, it } from "vitest";
import { find, searchable } from "../find";

const items = [
  { id: "stats", ...searchable("Statistiques", "gains courbe fuites leaks") },
  { id: "equite", ...searchable("Équité", "calculateur odds") },
  { id: "3bet", ...searchable("3-bet", "Relance d'une relance") },
  { id: "face", ...searchable("Face à un 3-bet : payer, relancer, passer", "Cours") },
];
const ids = (query: string) => find(items, query, 5).map((item) => item.id);

describe("recherche", () => {
  it("ignore accents, majuscules et tirets", () => {
    expect(ids("equite")).toEqual(["equite"]);
    expect(ids("ÉQUITÉ")).toEqual(["equite"]);
    expect(ids("3bet")).toEqual(["3bet", "face"]);
    expect(ids("3 bet")).toEqual(["3bet", "face"]);
  });
  it("cherche le début des mots, pas leur milieu", () => {
    expect(ids("aks")).toEqual([]);
    expect(ids("leak")).toEqual(["stats"]);
  });
  it("demande tous les mots et classe les titres d'abord", () => {
    expect(ids("relance")).toEqual(["face", "3bet"]);
    expect(ids("3-bet payer")).toEqual(["face"]);
    expect(ids("  ")).toEqual([]);
  });
});
