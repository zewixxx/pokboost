/** Ce que l'utilisateur construit lui-même : progression, capital, journal, ranges, plans de travail. */
import type { BankrollRule } from "../core/bankroll/limits";
import type { GameFormat } from "../core/hand/types";
import { dayKeyOf } from "../core/stats/aggregate";
import { emptyMemory, recordAnswer, recordHands, recordLesson, type TrainingMemory } from "../core/training/memory";
import { persisted } from "./persisted";
import { useStore } from "./store";

export const newId = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const today = (): string => dayKeyOf(new Date());

/* ── Entraînement ───────────────────────────────────────────────── */

export const training = persisted<TrainingMemory>("entrainement", emptyMemory(), (saved) => ({ ...emptyMemory(), ...saved }));
export const useTraining = (): TrainingMemory => useStore(training);

export const answered = (answer: { item?: string; topic: string; good: boolean }): void =>
  training.set((memory) => recordAnswer(memory, { ...answer, now: Date.now(), day: today() }));
export const lessonDone = (id: string, score: number): void =>
  training.set((memory) => recordLesson(memory, id, score, new Date().toISOString(), today()));
export const handsPlayed = (count: number): void => training.set((memory) => recordHands(memory, count, today()));

/* ── Sauvegarde ─────────────────────────────────────────────────── */

/** Dernière sauvegarde créée, pour rappeler d'en refaire une. */
export const lastBackup = persisted<{ at: string | null; hands: number }>("sauvegarde", { at: null, hands: 0 });

/* ── Capital ────────────────────────────────────────────────────── */

export interface BankrollEntry {
  id: string;
  /** AAAA-MM-JJ. */
  date: string;
  kind: "session" | "depot" | "retrait";
  /** Résultat de la session, ou montant déposé ou retiré (toujours positif). */
  amount: number;
  format?: GameFormat;
  /** « NL10 », « Expresso 5 € »… */
  stake?: string;
  minutes?: number;
  note: string;
}

export interface Bankroll {
  currency: string;
  rule: BankrollRule;
  entries: BankrollEntry[];
}

export const bankroll = persisted<Bankroll>("bankroll", { currency: "€", rule: "normal", entries: [] });
export const useBankroll = (): Bankroll => useStore(bankroll);
export const signedAmount = (entry: BankrollEntry): number => (entry.kind === "retrait" ? -entry.amount : entry.amount);

/* ── Journal ────────────────────────────────────────────────────── */

export type Grade = "A" | "B" | "C";

export interface JournalEntry {
  id: string;
  startedAt: string;
  endedAt: string | null;
  goal: string;
  /** De 1 (épuisé) à 5 (en pleine forme). */
  energy: number;
  stopLoss: string;
  grade: Grade | null;
  /** 0 = aucun tilt, 3 = perte de contrôle. */
  tilt: number;
  triggers: string[];
  lesson: string;
}

export const journal = persisted<JournalEntry[]>("journal", []);
export const useJournal = (): JournalEntry[] => useStore(journal);

/* ── Ranges personnelles ────────────────────────────────────────── */

export interface SavedRange {
  id: string;
  name: string;
  notation: string;
  at: string;
}

export const savedRanges = persisted<SavedRange[]>("ranges", []);
export const useSavedRanges = (): SavedRange[] => useStore(savedRanges);

/* ── Plans de travail sur une fuite ─────────────────────────────── */

export interface PlanProgress {
  startedAt: string;
  /** Étapes cochées. */
  steps: boolean[];
  /** Taux d'erreur au démarrage, pour mesurer le progrès. */
  rate: number;
}

export const plans = persisted<Record<string, PlanProgress>>("plans", {});
export const usePlans = (): Record<string, PlanProgress> => useStore(plans);
