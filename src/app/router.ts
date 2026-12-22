/** Navigation par l'adresse (#/mains/123) : liens partageables, bouton « précédent », aucun serveur à configurer. */
import { useMemo, useSyncExternalStore } from "react";

export interface Route {
  /** Morceaux du chemin : « /stats/fuites » → ["stats", "fuites"]. */
  segments: string[];
  query: URLSearchParams;
  /** Chemin complet sans les paramètres. */
  path: string;
}

export const href = (to: string): string => `#/${to.replace(/^\/+/, "")}`;

const currentHash = () => window.location.hash.replace(/^#\/?/, "");

/** Une adresse tapée à la main peut contenir un « % » isolé : on la garde telle quelle. */
const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

export function parseRoute(hash: string): Route {
  const [path, search = ""] = hash.split("?");
  const segments = path.split("/").filter(Boolean).map(decode);
  return { segments, query: new URLSearchParams(search), path: segments.join("/") };
}

const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, currentHash, () => "");
  return useMemo(() => parseRoute(hash), [hash]);
}

export function navigate(to: string, { replace = false } = {}): void {
  if (replace) {
    window.history.replaceState(null, "", href(to));
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else window.location.hash = href(to);
}

/** Modifie des paramètres de l'adresse sans ajouter d'étape à l'historique. Une valeur vide retire le paramètre. */
export function setQuery(changes: Record<string, string | null>): void {
  const { segments, query } = parseRoute(currentHash());
  const path = segments.map(encodeURIComponent).join("/");
  for (const [key, value] of Object.entries(changes)) {
    if (value) query.set(key, value);
    else query.delete(key);
  }
  const search = query.toString();
  navigate(search ? `${path}?${search}` : path, { replace: true });
}
