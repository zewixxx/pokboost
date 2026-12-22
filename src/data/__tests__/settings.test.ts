/** Le passage de Projet-pok à Pokboost ne doit rien faire perdre : réglages repris, nouveau tapis proposé une seule fois. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const NEW = "pokboost:reglages";
const OLD = "projet-pok:reglages";

/** Réglages lus au démarrage, comme au lancement de l'application. */
async function start() {
  vi.resetModules();
  return import("../settings");
}

beforeEach(() => localStorage.clear());

describe("réglages", () => {
  it("d'avant Pokboost sont repris, avec le nouveau tapis à la place de l'ancien par défaut", async () => {
    localStorage.setItem(OLD, JSON.stringify({ theme: "clair", felt: "vert", dailyGoal: 45, onboarded: true, playerName: "Léa" }));
    const { settings } = await start();
    expect(settings.get()).toMatchObject({ theme: "clair", felt: "nuit", dailyGoal: 45, onboarded: true, playerName: "Léa", effects: "complets" });
  });

  it("gardent un tapis que le joueur avait choisi", async () => {
    localStorage.setItem(OLD, JSON.stringify({ felt: "bordeaux" }));
    expect((await start()).settings.get().felt).toBe("bordeaux");
  });

  it("s'écrivent sous le nouveau nom, et le vert choisi ensuite reste vert", async () => {
    localStorage.setItem(OLD, JSON.stringify({ felt: "vert", dailyGoal: 30 }));
    (await start()).updateSettings({ felt: "vert" });
    expect(JSON.parse(localStorage.getItem(NEW)!)).toMatchObject({ felt: "vert", dailyGoal: 30 });
    expect((await start()).settings.get()).toMatchObject({ felt: "vert", dailyGoal: 30 });
  });

  it("de la version 0.1 gardent le thème et la taille du texte", async () => {
    localStorage.setItem("projet-pok:preferences", JSON.stringify({ theme: "dark", textSize: "large" }));
    expect((await start()).settings.get()).toMatchObject({ theme: "sombre", largeText: true });
  });

  it("illisibles : l'application démarre avec ceux par défaut", async () => {
    localStorage.setItem(NEW, "{cassé");
    const { settings, DEFAULT_SETTINGS } = await start();
    expect(settings.get()).toEqual(DEFAULT_SETTINGS);
  });
});
