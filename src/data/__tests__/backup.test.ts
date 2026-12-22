import { beforeEach, describe, expect, it } from "vitest";
import { GG_CASH, STARS_ZOOM, WINAMAX_CASH, WINAMAX_PKO, WINAMAX_SUMMARY } from "../../core/__tests__/samples";
import { createBackup, inspectBackup, restoreBackup } from "../backup";
import { resetDatabase } from "../db";
import { fromText } from "../files";
import { importFiles } from "../importer";
import { library, loadLibrary, setHandNote, toggleStar, updatePlayer } from "../library";
import { loadAllDocuments, writeDocuments } from "../persisted";
import { answered, bankroll, journal, savedRanges, training } from "../personal";
import { settings, updateSettings } from "../settings";

const importAll = () => importFiles([GG_CASH, STARS_ZOOM, WINAMAX_CASH, WINAMAX_PKO, WINAMAX_SUMMARY].map((text, i) => fromText(text, `partie-${i}.txt`)), "test");

const snapshot = () => {
  const { rows, results, marks, players, decisions } = library.get();
  return { rows: rows.map((row) => row.id), results: results.length, marks: [...marks.values()], players: [...players.values()].map(({ key, hands, counters, note }) => [key, hands, counters, note]).sort(), decisions: decisions.size };
};

/** Même navigateur vidé, ou nouvel appareil. */
async function freshDevice() {
  resetDatabase();
  await loadLibrary();
  await writeDocuments([], { clear: true });
}

beforeEach(async () => {
  resetDatabase();
  await loadLibrary();
  await loadAllDocuments();
  await writeDocuments([], { clear: true });
});

describe("sauvegarde", () => {
  it("se restaure à l'identique sur un nouvel appareil", async () => {
    await importAll();
    const [first, second] = library.get().rows;
    await setHandNote(first.id, "À revoir avec Léa");
    await toggleStar(second.id);
    const rival = [...library.get().players.keys()][0];
    await updatePlayer(rival, { note: "paie tout", tag: "facile" });
    bankroll.set({ currency: "€", rule: "prudent", entries: [{ id: "a", date: "2026-01-02", kind: "depot", amount: 200, note: "" }] });
    savedRanges.set([{ id: "r", name: "Mon ouverture", notation: "22+, AJs+", at: "2026-01-01" }]);
    answered({ topic: "cotes", good: true });
    const before = snapshot();
    const { name, blob } = await createBackup();
    expect(name).toMatch(/^pokboost-sauvegarde-\d{4}-\d\d-\d\d\.gz$/);
    expect((await inspectBackup(blob)).hands).toBe(before.rows.length);

    await freshDevice();
    expect(library.get().rows).toHaveLength(0);
    expect(bankroll.get().entries).toHaveLength(0);

    const outcome = await restoreBackup(blob, "fusionner");
    expect(outcome).toEqual({ hands: before.rows.length, duplicates: 0 });
    expect(snapshot()).toEqual(before);
    expect(bankroll.get()).toMatchObject({ rule: "prudent", entries: [{ id: "a", amount: 200 }] });
    expect(savedRanges.get()[0].name).toBe("Mon ouverture");
    expect(training.get().topics.cotes).toEqual({ seen: 1, good: 1 });
  });

  it("restaurée deux fois, ne compte rien deux fois", async () => {
    await importAll();
    answered({ topic: "outs", good: false });
    const before = snapshot();
    const { blob } = await createBackup();
    const outcome = await restoreBackup(blob, "fusionner");
    expect(outcome).toEqual({ hands: 0, duplicates: before.rows.length });
    expect(snapshot()).toEqual(before);
    expect(training.get().topics.outs).toEqual({ seen: 1, good: 0 });
  });

  it("fusionner garde ce qui a été ajouté ici entre-temps", async () => {
    bankroll.set({ currency: "€", rule: "normal", entries: [{ id: "a", date: "2026-01-02", kind: "depot", amount: 200, note: "" }] });
    const { blob } = await createBackup();
    bankroll.set((previous) => ({ ...previous, entries: [...previous.entries, { id: "b", date: "2026-01-03", kind: "session", amount: 12, note: "" }] }));
    await restoreBackup(blob, "fusionner");
    expect(bankroll.get().entries.map((entry) => entry.id)).toEqual(["a", "b"]);
  });

  it("remplacer efface le reste et reprend les réglages", async () => {
    updateSettings({ dailyGoal: 45 });
    const { blob } = await createBackup();
    updateSettings({ dailyGoal: 10 });
    await importAll();
    journal.set([{ id: "j", startedAt: "2026-01-01T10:00:00Z", endedAt: null, goal: "", energy: 3, stopLoss: "", grade: null, tilt: 0, triggers: [], lesson: "" }]);
    await restoreBackup(blob, "remplacer");
    expect(library.get().rows).toHaveLength(0);
    expect(journal.get()).toHaveLength(0);
    expect(settings.get().dailyGoal).toBe(45);
  });

  it("refuse un fichier étranger ou abîmé sans rien effacer", async () => {
    await importAll();
    const before = snapshot();
    const { blob } = await createBackup();
    await expect(inspectBackup(new Blob(["bonjour"]))).rejects.toThrow("pas une sauvegarde");
    await expect(inspectBackup(new Blob(['["entete",{"app":"autre"}]']))).rejects.toThrow("pas une sauvegarde");
    await expect(restoreBackup(blob.slice(0, Math.floor(blob.size / 2)), "remplacer")).rejects.toThrow("abîmé");
    expect(snapshot()).toEqual(before);
  });

  it("se restaure aussi quand elle date d'avant Pokboost", async () => {
    await importAll();
    const before = snapshot();
    const { blob } = await createBackup();
    const text = await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip") as never)).text();
    const former = new Blob([text.replace('"app":"pokboost"', '"app":"projet-pok"')]);
    await freshDevice();
    expect((await restoreBackup(former, "fusionner")).hands).toBe(before.rows.length);
    expect(snapshot()).toEqual(before);
  });

  it("refuse une sauvegarde d'une version plus récente", async () => {
    const future = new Blob([`${JSON.stringify(["entete", { app: "projet-pok", format: 99, at: "", hands: 0 }])}\n`]);
    await expect(inspectBackup(future)).rejects.toThrow("version plus récente");
  });
});
