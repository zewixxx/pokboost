import { createStore } from "../data/store";

/** La barre Boost est-elle ouverte ? N'importe quel écran peut l'ouvrir. */
export const boost = createStore(false);
export const openBoost = (): void => boost.set(true);
