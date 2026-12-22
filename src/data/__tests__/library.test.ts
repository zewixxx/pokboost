import { beforeEach, describe, expect, it } from "vitest";
import { WINAMAX_CASH, WINAMAX_PKO } from "../../core/__tests__/samples";
import { isReadError } from "../../core/parsers/common";
import { profileOf } from "../../core/stats/profiles";
import { countersOf, pendingHands } from "../analyst";
import { database, resetDatabase } from "../db";
import { runDiagnostic } from "../diagnostic";
import { toCsv } from "../download";
import { exampleHands, loadExample, removeExample } from "../example";
import { fromText } from "../files";
import { describe as describeHands, importFiles } from "../importer";
import { library, loadLibrary, rebuildIndex } from "../library";

beforeEach(async () => {
  resetDatabase();
  await loadLibrary();
});

describe("session d'exemple", () => {
  it("arrive déjà analysée, avec des adversaires reconnaissables, et se retire sans laisser de trace", async () => {
    await loadExample();
    const { rows, players, results } = library.get();
    expect(rows.length).toBeGreaterThan(250);
    expect(results.length).toBeGreaterThan(0);
    // Si ce test échoue après un changement du moteur : npx vite-node scripts/gen-example.ts
    expect(pendingHands()).toEqual([]);
    const profiles = new Set([...players.values()].map((player) => profileOf(countersOf(player)).id));
    expect(profiles.size).toBeGreaterThanOrEqual(3);
    expect(Math.max(...rows.map((row) => Date.parse(row.playedAt)))).toBeLessThan(Date.now());

    await removeExample();
    expect(exampleHands()).toEqual([]);
    expect(library.get().players.size).toBe(0);
    expect(library.get().decisions.size).toBe(0);
  });
});

describe("diagnostic", () => {
  const find = async (id: string) => (await runDiagnostic()).find((check) => check.id === id);

  it("ne signale rien d'anormal sur des mains saines", async () => {
    await importFiles([fromText(WINAMAX_CASH, "cash.txt"), fromText(WINAMAX_PKO, "pko.txt")], "test");
    const status = Object.fromEntries((await runDiagnostic()).map((check) => [check.id, check.status]));
    // Les mains viennent d'arriver : elles attendent encore leur analyse. Sans worker, les calculs restent justes mais lents.
    expect(status).toMatchObject({ index: "ok", comptes: "ok", adversaires: "ok", analyses: "attention", calculs: "attention", incidents: "ok" });
  });

  it("repère un index abîmé et le répare", async () => {
    await importFiles([fromText(WINAMAX_CASH, "cash.txt")], "test");
    const healthy = library.get().rows;
    const db = await database();
    await db.write([{ store: "rows", put: healthy.map((row) => [row.id, { ...row, net: row.net + 50 }]) }]);
    await loadLibrary();
    const check = await find("index");
    expect(check?.status).toBe("probleme");
    await check!.fix!.run();
    expect((await find("index"))?.status).toBe("ok");
    expect(library.get().rows).toEqual(healthy);
  });

  it("recalcule les fiches d'adversaires sans perdre les notes", async () => {
    await importFiles([fromText(WINAMAX_CASH, "cash.txt")], "test");
    const before = library.get().players;
    await rebuildIndex(describeHands);
    expect(library.get().players).toEqual(before);
  });
});

describe("fichiers", () => {
  it("sépare les vraies erreurs des mains écartées exprès", () => {
    expect(["variante", "incomplete", "sans-heros"].some((code) => isReadError({ code: code as never }))).toBe(false);
    expect(isReadError({ code: "format" as never })).toBe(true);
  });

  it("exporte un tableau que les tableurs français lisent, sans formule cachée", () => {
    const text = toCsv(["Nom", "Gain"], [["=1+1", 1234.567], ['Léa; "la reine"', -0.5]]);
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.slice(1).split("\r\n")).toEqual(["Nom;Gain", "'=1+1;1234,57", '"Léa; ""la reine""";-0,5', ""]);
  });
});
