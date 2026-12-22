/** Historique des problèmes rencontrés, pour l'écran Diagnostic. Gardé sur l'appareil, jamais envoyé. */
import { createStore } from "./store";

export interface Incident {
  id: string;
  at: string;
  area: "stockage" | "import" | "analyse" | "calcul" | "interface";
  message: string;
  detail: string;
}

const KEY = "pokboost:incidents";
const LIMIT = 60;

function load(): Incident[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Incident[];
  } catch {
    return [];
  }
}

export const incidents = createStore<Incident[]>(load());

const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(incidents.get()));
  } catch {
    // Rien à faire de plus : l'incident reste visible pendant la visite.
  }
};

export function reportIncident(area: Incident["area"], message: string, error?: unknown): void {
  const detail = error instanceof Error ? `${error.name} : ${error.message}` : error ? String(error) : "";
  const [last] = incidents.get();
  // La même erreur en boucle ne remplit pas l'historique.
  if (last && last.message === message && last.detail === detail && Date.now() - Date.parse(last.at) < 60_000) return;
  const incident: Incident = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    area,
    message,
    detail: detail.slice(0, 500),
  };
  incidents.set((list) => [incident, ...list].slice(0, LIMIT));
  save();
}

export function clearIncidents(): void {
  incidents.set([]);
  save();
}

export function watchErrors(): void {
  window.addEventListener("error", (event) => reportIncident("interface", "Erreur inattendue", event.error ?? event.message));
  window.addEventListener("unhandledrejection", (event) => reportIncident("interface", "Opération interrompue", event.reason));
}
