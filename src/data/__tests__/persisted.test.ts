import { beforeEach, describe, expect, it } from "vitest";
import { database, MemoryDatabase, resetDatabase } from "../db";
import { flushAllDocuments, loadAllDocuments, persisted, savedDocuments, writeDocuments } from "../persisted";

describe("documents personnels", () => {
  beforeEach(() => resetDatabase(new MemoryDatabase()));

  it("sont relus à la visite suivante, même déclarés par un écran ouvert après le démarrage", async () => {
    await loadAllDocuments();
    await (await database()).write([{ store: "kv", put: [["tardif", { score: 7 }]] }]);
    const late = persisted("tardif", { score: 0 });
    await loadAllDocuments();
    expect(late.get()).toEqual({ score: 7 });
    late.set((value) => ({ score: value.score + 1 }));
    await flushAllDocuments();
    expect(await savedDocuments()).toContainEqual(["tardif", { score: 8 }]);
  });

  it("une modification faite avant la lecture ne remplace pas la valeur enregistrée", async () => {
    await (await database()).write([{ store: "kv", put: [["presse", [1, 2]]] }]);
    const eager = persisted<number[]>("presse", []);
    eager.set((list) => [...list, 3]);
    await eager.load();
    await Promise.resolve();
    expect(eager.get()).toEqual([1, 2, 3]);
  });

  it("tout remettre à zéro ramène la valeur de départ", async () => {
    const notes = persisted<string[]>("a-effacer", []);
    await notes.load();
    notes.set(["texte"]);
    await writeDocuments([], { clear: true });
    expect(notes.get()).toEqual([]);
    expect(await savedDocuments()).toEqual([]);
  });

  it("une modification locale en attente l'emporte sur une relecture", async () => {
    const counter = persisted("compteur", 0);
    await counter.load();
    counter.set(5);
    await counter.reload();
    expect(counter.get()).toBe(5);
  });
});
