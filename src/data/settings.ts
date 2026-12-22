/** Réglages de l'application. Gardés dans localStorage pour appliquer le thème avant le premier affichage. */
import type { AnalysisPower } from "../core/analysis/postflop";
import type { VillainProfile } from "../core/analysis/model";
import { desktop } from "./desktop";
import { createStore, useStore } from "./store";

export type Theme = "systeme" | "sombre" | "clair";
export type PlayerLevel = "debutant" | "intermediaire" | "avance";
export type MainGame = "cash" | "mtt" | "spin";
export type Felt = "nuit" | "vert" | "bleu" | "bordeaux" | "ardoise";

export interface Settings {
  theme: Theme;
  largeText: boolean;
  /** Jeu à quatre couleurs : carreaux bleus, trèfles verts. */
  fourColors: boolean;
  felt: Felt;
  level: PlayerLevel;
  game: MainGame;
  /** Objectif quotidien, en points (une question = 1, une leçon = 10). */
  dailyGoal: number;
  onboarded: boolean;
  /** Nom affiché à la table d'entraînement. */
  playerName: string;
  /** Part des cœurs du processeur utilisée pour l'analyse de fond. */
  effort: "discret" | "equilibre" | "maximum";
  precision: AnalysisPower;
  profile: VillainProfile;
  /** Lancer l'analyse dès qu'un import se termine. */
  autoAnalyze: boolean;
  /** À la table d'entraînement : commentaire après chaque décision, et cotes affichées. */
  coach: boolean;
  showOdds: boolean;
  /** « calmes » : ni lumière mouvante, ni transition. Pour les petites machines, ou par goût. */
  effects: "complets" | "calmes";
  /** Petits sons à la table (cartes, jetons, fin de main). */
  sounds: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "systeme",
  largeText: false,
  fourColors: false,
  felt: "nuit",
  level: "debutant",
  game: "cash",
  dailyGoal: 20,
  onboarded: false,
  playerName: "Toi",
  effort: "equilibre",
  precision: "normale",
  profile: "standard",
  autoAnalyze: true,
  coach: true,
  showOdds: true,
  effects: "complets",
  sounds: false,
};

const KEY = "pokboost:reglages";
/** Réglages d'avant Pokboost, puis ceux de la version 0.1 : repris au premier lancement. */
const OLD_KEYS = ["projet-pok:reglages", "projet-pok:preferences"] as const;

function load(): Settings {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return { ...DEFAULT_SETTINGS, ...(JSON.parse(saved) as Partial<Settings>) };
    const before = localStorage.getItem(OLD_KEYS[0]);
    if (before) {
      const { felt, ...kept } = JSON.parse(before) as Partial<Settings>;
      // Le vert était le tapis par défaut : il laisse la place au nouveau. Un tapis choisi est gardé.
      return { ...DEFAULT_SETTINGS, ...kept, ...(felt && felt !== "vert" ? { felt } : {}) };
    }
    // Version 0.1 : on garde le thème et la taille du texte.
    const old = JSON.parse(localStorage.getItem(OLD_KEYS[1]) ?? "{}") as { theme?: string; textSize?: string };
    return {
      ...DEFAULT_SETTINGS,
      theme: old.theme === "dark" ? "sombre" : old.theme === "light" ? "clair" : "systeme",
      largeText: old.textSize === "large",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const settings = createStore<Settings>(load());

settings.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings.get()));
  } catch {
    // Stockage refusé : les réglages valent pour cette visite seulement.
  }
  applyAppearance();
});

export const updateSettings = (patch: Partial<Settings>): void => settings.set((previous) => ({ ...previous, ...patch }));
export const useSettings = (): Settings => useStore(settings);

const prefersLight = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches;

export const isLight = (): boolean => {
  const { theme } = settings.get();
  return theme === "clair" || (theme === "systeme" && prefersLight());
};

/** Reporte l'apparence choisie sur <html> : les styles font le reste. */
export function applyAppearance(): void {
  const { theme, largeText, fourColors, felt, effects } = settings.get();
  const root = document.documentElement;
  root.dataset.theme = isLight() ? "light" : "dark";
  root.dataset.text = largeText ? "large" : "normal";
  root.dataset.deck = fourColors ? "four" : "two";
  root.dataset.felt = felt;
  root.dataset.effects = effects === "calmes" ? "calm" : "full";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isLight() ? "#f3f3f1" : "#07090d");
  void desktop()?.appearance(theme === "clair" ? "light" : theme === "sombre" ? "dark" : "system");
}

/** Suit le thème de l'appareil, et les réglages changés dans un autre onglet. */
export function watchSettings(): void {
  window.addEventListener("storage", (event) => {
    if (event.key === KEY && event.newValue && event.newValue !== JSON.stringify(settings.get())) settings.set(load());
  });
  if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", applyAppearance);
}
