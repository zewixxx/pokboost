import { useEffect, useLayoutEffect, useReducer, useState } from "react";
import { startAnalysis } from "../data/analyst";
import { database } from "../data/db";
import { folderAccess } from "../data/files";
import { folders, syncFolder } from "../data/importer";
import { reportIncident, watchErrors } from "../data/incidents";
import { loadLibrary, useLibrary } from "../data/library";
import { flushAllDocuments, loadAllDocuments, reloadDocument } from "../data/persisted";
import { watchRooms } from "../data/rooms";
import { settings, watchSettings } from "../data/settings";
import { watchTabs } from "../data/tabs";
import { LinkButton } from "../ui/Button";
import { passage, scrollToTop } from "../ui/motion";
import { Logo } from "./Logo";
import { ErrorBoundary, Page } from "./Page";
import { useRoute, type Route } from "./router";
import { exists, openScreen, screenOf } from "./screens";
import { Shell } from "./Shell";

export interface PageRoute {
  route: Route;
}

/** Relit les dossiers suivis : accès déjà accordé seulement, jamais de demande surprise au démarrage. */
async function syncFolders(): Promise<void> {
  for (const folder of folders.get()) {
    try {
      if (folder.dir || (folder.handle && (await folderAccess(folder.handle, false)))) await syncFolder(folder.id);
    } catch (error) {
      reportIncident("import", `Dossier inaccessible : ${folder.name}`, error);
    }
  }
}

let booting: Promise<void> | null = null;

export function boot(): Promise<void> {
  booting ??= (async () => {
    watchErrors();
    watchSettings();
    watchTabs((changes) => {
      for (const change of changes) void (change.kind === "mains" ? loadLibrary() : reloadDocument(change.key));
    });
    // Fermeture ou changement d'application : ce qui attend est écrit tout de suite.
    window.addEventListener("pagehide", () => void flushAllDocuments());
    document.addEventListener("visibilitychange", () => document.hidden && void flushAllDocuments());
    await database();
    await Promise.all([loadLibrary(), loadAllDocuments()]);
    void syncFolders().then(() => (settings.get().autoAnalyze ? startAnalysis() : undefined));
  })();
  return booting;
}

function Loading() {
  return (
    <div className="page page--opening" role="status" aria-label="Chargement">
      <Logo size={44} busy />
    </div>
  );
}

/** Premier affichage d'un écran, ou nouvel essai après une coupure. */
function Opening({ section, onReady }: { section: string; onReady: () => void }) {
  const [failure, setFailure] = useState<{ error: Error } | null>(null);
  useEffect(() => {
    openScreen(section).then(onReady, (error: Error) => setFailure({ error }));
  }, [section, onReady]);
  if (failure) throw failure.error;
  return <Loading />;
}

/** L'écran en place y reste tant que le suivant n'est pas prêt, puis lui laisse la place en fondu. */
function useShownRoute(route: Route): Route {
  const [shown, setShown] = useState(route);
  useEffect(() => {
    if (route.path === shown.path) return;
    let current = true;
    const show = () => current && passage(() => setShown(route));
    openScreen(route.segments[0] ?? "").then(show, show);
    return () => {
      current = false;
    };
  }, [route, shown.path]);
  // Un filtre qui change dans l'adresse s'applique tout de suite.
  return route.path === shown.path ? route : shown;
}

export default function App() {
  const route = useRoute();
  const shown = useShownRoute(route);
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const ready = useLibrary((state) => state.ready);
  const section = shown.segments[0] ?? "";
  const Current = screenOf(section);

  useEffect(() => {
    boot().catch((error: unknown) => reportIncident("stockage", "Démarrage incomplet", error));
    watchRooms();
  }, []);
  useLayoutEffect(scrollToTop, [shown.path]);

  return (
    <Shell route={route} busy={shown.path !== route.path}>
      <ErrorBoundary resetKey={shown.path}>
        {!ready ? (
          <Loading />
        ) : Current ? (
          <Current key={section} route={shown} />
        ) : exists(section) ? (
          <Opening key={section} section={section} onReady={refresh} />
        ) : (
          <Page title="Page introuvable" lead="Ce lien ne mène nulle part : la page a peut-être changé de nom.">
            <div>
              <LinkButton to="" variant="primary">
                Revenir à l'accueil
              </LinkButton>
            </div>
          </Page>
        )}
      </ErrorBoundary>
    </Shell>
  );
}
