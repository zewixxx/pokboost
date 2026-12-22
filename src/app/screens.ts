/** Les écrans : un fichier par écran, chargé seulement quand on l'ouvre. */
import type { ComponentType } from "react";
import { loadAllDocuments } from "../data/persisted";
import type { PageRoute } from "./App";

type Screen = ComponentType<PageRoute>;

const LOADERS: Record<string, () => Promise<{ default: Screen }>> = {
  "": () => import("../features/home/HomePage"),
  cours: () => import("../features/courses/CoursesPage"),
  entrainement: () => import("../features/training/TrainingPage"),
  jouer: () => import("../features/play/PlayPage"),
  mains: () => import("../features/hands/HandsPage"),
  stats: () => import("../features/stats/StatsPage"),
  adversaires: () => import("../features/opponents/OpponentsPage"),
  ranges: () => import("../features/ranges/RangesPage"),
  equite: () => import("../features/equity/EquityPage"),
  solveur: () => import("../features/solver/SolverPage"),
  tournoi: () => import("../features/tournament/TournamentPage"),
  bankroll: () => import("../features/bankroll/BankrollPage"),
  journal: () => import("../features/journal/JournalPage"),
  importer: () => import("../features/import/ImportPage"),
  reglages: () => import("../features/settings/SettingsPage"),
  aide: () => import("../features/help/HelpPage"),
};

const ready = new Map<string, Screen>();
const loading = new Map<string, Promise<void>>();

export const exists = (section: string): boolean => section in LOADERS;
export const screenOf = (section: string): Screen | undefined => ready.get(section);

/** Charge un écran, une seule fois. Une coupure n'est pas retenue : l'appel suivant réessaie. */
export function openScreen(section: string): Promise<void> {
  const known = loading.get(section);
  if (known || !exists(section)) return known ?? Promise.resolve();
  const work = LOADERS[section]().then(async (module) => {
    // Un écran peut déclarer ses propres documents : ils sont lus avant son premier affichage.
    await loadAllDocuments();
    ready.set(section, module.default);
  });
  loading.set(section, work);
  work.catch(() => loading.delete(section));
  return work;
}
