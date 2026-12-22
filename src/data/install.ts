/** Installation sur l'appareil (PWA) et mises à jour de la version web. Sans objet dans la version Windows. */
import { desktop } from "./desktop";
import { createStore } from "./store";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface InstallState {
  /** Le navigateur accepte d'installer l'application d'un clic. */
  ready: boolean;
  installed: boolean;
  /** Nouvelle version téléchargée, active au prochain chargement. */
  update: boolean;
}

const standalone = () =>
  typeof matchMedia === "function" && (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);

export const install = createStore<InstallState>({ ready: false, installed: false, update: false });
const patch = (changes: Partial<InstallState>) => install.set((state) => ({ ...state, ...changes }));

let saved: InstallPrompt | null = null;
let waiting: ServiceWorker | null = null;

export function watchInstall(): void {
  if (desktop()) return;
  patch({ installed: standalone() });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    saved = event as InstallPrompt;
    patch({ ready: true });
  });
  window.addEventListener("appinstalled", () => {
    saved = null;
    patch({ ready: false, installed: true });
  });
}

/** Ouvre la demande du navigateur. Rend `true` si l'installation est acceptée. */
export async function installApp(): Promise<boolean> {
  if (!saved) return false;
  const prompt = saved;
  saved = null;
  patch({ ready: false });
  await prompt.prompt();
  return (await prompt.userChoice).outcome === "accepted";
}

/** Garde l'application en réserve pour l'utiliser hors ligne. Seulement une fois publiée. */
export function registerOffline(): void {
  if (!import.meta.env.PROD || desktop() || !("serviceWorker" in navigator) || !location.protocol.startsWith("http")) return;
  const announce = (worker: ServiceWorker | null) => {
    // Sans version précédente, c'est la première visite : rien à annoncer.
    if (!worker || !navigator.serviceWorker.controller) return;
    waiting = worker;
    patch({ update: true });
  };
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then(
      (registration) => {
        announce(registration.waiting);
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => worker.state === "installed" && announce(worker));
        });
      },
      // Sans ce service, l'application marche, mais seulement avec une connexion.
      () => undefined,
    );
  });
}

/** Passe à la nouvelle version, puis recharge la page. */
export function applyUpdate(): void {
  navigator.serviceWorker?.addEventListener("controllerchange", () => location.reload(), { once: true });
  if (waiting) waiting.postMessage("activer");
  else location.reload();
}
