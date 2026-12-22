/** Mouvement et chaleur de l'interface : ce qui bouge, et ce qui reste immobile quand le joueur préfère le calme. */
import { useEffect } from "react";
import { flushSync } from "react-dom";
import { settings } from "../data/settings";
import { createStore } from "../data/store";

const matches = (query: string) => typeof matchMedia === "function" && matchMedia(query).matches;

/** Vrai quand rien ne doit bouger : réglage de l'application, ou de l'appareil. */
export const calm = (): boolean => settings.get().effects === "calmes" || matches("(prefers-reduced-motion: reduce)");

let latest = 0;

/** Remplace un écran par un autre en fondu, quand le navigateur sait le faire. Sinon, tout de suite. */
export function passage(update: () => void): void {
  if (typeof document.startViewTransition !== "function" || calm() || document.hidden) return update();
  const root = document.documentElement;
  const mine = ++latest;
  root.dataset.passage = "";
  const { finished } = document.startViewTransition(() => flushSync(update));
  void finished
    .catch(() => undefined)
    .then(() => {
      if (mine === latest) delete root.dataset.passage;
    });
}

/** Remonte en haut de l'écran affiché. Sur ordinateur c'est le contenu qui défile, sur téléphone c'est la page. */
export function scrollToTop(): void {
  document.getElementById("contenu")?.scrollTo?.(0, 0);
  window.scrollTo?.(0, 0);
}

const REST = 0.18;

/** Chaleur ambiante, de 0 (froid, calme) à 1 (brûlant). La lumière du fond la suit. */
export const heat = createStore(REST);

/** Règle la chaleur ambiante tant que l'écran est affiché. */
export function useHeat(value: number): void {
  useEffect(() => {
    heat.set(Math.min(1, Math.max(0, value)));
    return () => heat.set(REST);
  }, [value]);
}

/** Le pointeur éclaire la surface cliquable qu'il survole : sa place est donnée aux styles (`--mx`, `--my`). */
export function followPointer(event: PointerEvent): void {
  if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
  const surface = event.target.closest<HTMLElement>(".tile, .step, .btn--boost, .hand, .lessons__item, .answer");
  if (!surface) return;
  const { left, top } = surface.getBoundingClientRect();
  surface.style.setProperty("--mx", `${Math.round(event.clientX - left)}px`);
  surface.style.setProperty("--my", `${Math.round(event.clientY - top)}px`);
}
