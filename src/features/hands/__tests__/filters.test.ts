import { composeHand } from "../../../core/hand/compose";
import { rivalsOf } from "../../../core/hand/state";
import type { ProfileId } from "../../../core/stats/profiles";
import { rowOf, type HandRow } from "../../../core/stats/rows";
import { playerKey } from "../../../data/library";
import { applyFilters, readFilters } from "../filters";

const NAMES = { BTN: "Margot", BB: "Alix", SB: "Karim" };
const hand = (id: string, hero: "CO" | "BB", line: string) =>
  composeHand({ id, hero, cards: { [hero]: "AhKd" }, line, room: "winamax", names: hero === "BB" ? { BTN: "Margot" } : NAMES });

describe("adversaires du coup", () => {
  it("ne retient que les joueurs actifs tant que le héros est là", () => {
    const names = (line: string, hero: "CO" | "BB" = "CO") => {
      const played = hand("a", hero, line);
      return rivalsOf(played).map((i) => played.players[i].name);
    };
    expect(names("CO r2.5, BTN c, BB c | Ks7d2c: BB x, CO b5, BTN f, BB c | 5h: BB x, CO x | 9s: BB x, CO x")).toEqual(["Margot", "Alix"]);
    // Vol de blindes réussi : personne n'a disputé le coup.
    expect(names("CO r2.5, BTN f, SB f, BB f")).toEqual([]);
    // Après l'abandon du héros, la suite ne le concerne plus.
    expect(names("CO r2.5, BTN r8, SB c, CO f | Ks7d2c: SB x, BTN b9, SB f")).toEqual(["Margot", "Karim"]);
    expect(names("BTN r2.5, BB f", "BB")).toEqual(["Margot"]);
  });
});

describe("filtres", () => {
  const rows = [
    hand("1", "CO", "CO r2.5, BTN c | Ks7d2c: CO b3, BTN f"),
    hand("2", "CO", "CO r2.5, BB c | Ks7d2c: BB x, CO b3, BB f"),
    hand("3", "CO", "CO r2.5, BTN f, SB f, BB f"),
  ].map((item) => rowOf(item) as HandRow);
  const profiles = new Map<string, ProfileId>([
    [playerKey("winamax", "Margot"), "station"],
    [playerKey("winamax", "Alix"), "nit"],
  ]);
  const find = (query: string) => applyFilters(rows, readFilters(new URLSearchParams(query), "reelles"), profiles, { marks: new Map(), decisions: new Map() }).map((row) => row.id);

  it("trouve les coups disputés contre un type d'adversaire ou un joueur précis", () => {
    expect(find("")).toEqual(["1", "2", "3"]);
    expect(find("contre=station")).toEqual(["1"]);
    expect(find("contre=nit")).toEqual(["2"]);
    expect(find("contre=lag")).toEqual([]);
    expect(find(`joueur=${encodeURIComponent(playerKey("winamax", "Alix"))}`)).toEqual(["2"]);
  });

  it("combine avec les autres filtres", () => {
    expect(find("contre=station&type=gagnees")).toEqual(["1"]);
    expect(find("contre=station&type=perdues")).toEqual([]);
    expect(find("position=CO&tri=gain")).toHaveLength(3);
    expect(find("position=BB")).toEqual([]);
  });
});
