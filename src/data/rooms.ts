/** Rooms ouvertes sur l'ordinateur (version Windows) : pour conseiller de fermer Pokboost avant de jouer. */
import { desktop } from "./desktop";
import { createStore } from "./store";

export const openRooms = createStore<readonly string[]>([]);

/** Une vérification coûte peu, mais il n'y a pas d'urgence : au retour sur la fenêtre, puis toutes les deux minutes. */
const EVERY = 120_000;

export async function checkRooms(): Promise<void> {
  const bridge = desktop();
  if (!bridge) return;
  try {
    const ids = await bridge.openRooms();
    // Même liste : on garde l'ancienne pour ne rien redessiner.
    openRooms.set((previous) => (previous.join() === ids.join() ? previous : ids));
  } catch {
    // Windows n'a pas répondu : pas d'alerte plutôt qu'une fausse.
  }
}

export function watchRooms(): void {
  if (!desktop()) return;
  void checkRooms();
  window.addEventListener("focus", () => void checkRooms());
  window.setInterval(() => void checkRooms(), EVERY);
}
