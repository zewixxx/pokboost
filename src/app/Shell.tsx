import { useEffect, useState, type ReactNode } from "react";
import { MoreHorizontal, Pause, RefreshCw, Search as SearchIcon } from "lucide-react";
import { analyst, pauseAnalysis } from "../data/analyst";
import { importProgress } from "../data/importer";
import { applyUpdate, install } from "../data/install";
import { useStore } from "../data/store";
import { today, useTraining } from "../data/personal";
import { stepsDone } from "../features/home/programme";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Dialog } from "../ui/Dialog";
import { fmt, plural } from "../ui/format";
import { Progress } from "../ui/Layout";
import { followPointer } from "../ui/motion";
import { toast, Toasts } from "../ui/toast";
import { typing } from "../ui/useKeys";
import { Ambience } from "./Ambience";
import { Logo } from "./Logo";
import { RoomAlert } from "./RoomAlert";
import { boost, openBoost } from "./boost";
import { ALL_ITEMS, DOCK, NAV, NAV_FOOT, type NavItem } from "./nav";
import { href, type Route } from "./router";
import { openScreen } from "./screens";
import { Search } from "./Search";

function NavLink({ item, active, onClick }: { item: NavItem; active: boolean; onClick?: () => void }) {
  return (
    <a className="nav__link" href={href(item.to)} aria-current={active ? "page" : undefined} onClick={onClick} onPointerEnter={() => void openScreen(item.to).catch(() => undefined)} title={item.label}>
      <item.icon size={18} aria-hidden />
      <span className="nav__label">{item.label}</span>
    </a>
  );
}

const remaining = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`);

/** Travail en cours : import ou analyse de fond. Invisible quand il n'y a rien. */
function Activity() {
  const reading = useStore(importProgress);
  const { running, done, total, remaining: left } = useStore(analyst);
  if (reading)
    return (
      <div className="activity" role="status">
        <span className="small strong">Lecture des fichiers</span>
        <Progress value={reading.done} max={reading.files} label="Fichiers lus" />
        <span className="tiny muted">
          {fmt(reading.done, 0)} / {plural(reading.files, "fichier")} · {plural(reading.hands, "main")}
        </span>
      </div>
    );
  if (!running) return null;
  return (
    <div className="activity">
      <div className="row row--between row--nowrap">
        <span className="small strong">Analyse des mains</span>
        <Button size="sm" variant="ghost" icon={Pause} aria-label="Mettre l'analyse en pause" onClick={() => void pauseAnalysis()} />
      </div>
      <Progress value={done} max={total} label="Mains analysées" />
      <span className="tiny muted">
        {fmt(done, 0)} / {fmt(total, 0)}
        {left !== null && ` · encore ${remaining(left)}`}
      </span>
    </div>
  );
}

/** Nouvelle version du site, déjà téléchargée : il ne reste qu'à recharger la page. */
function NewVersion() {
  if (!useStore(install).update) return null;
  return (
    <button type="button" className="nav__link nav__link--update" onClick={applyUpdate} title="Recharger avec la nouvelle version">
      <RefreshCw size={18} aria-hidden />
      <span className="nav__label">Mettre à jour</span>
    </button>
  );
}

/** Les trois carreaux du jour, allumés un par un par le programme. */
function Ignition() {
  const done = stepsDone(useTraining().days[today()]).filter(Boolean).length;
  return (
    <span className="ignition nav__label" title={`${done} carreau${done > 1 ? "x" : ""} sur 3 allumé${done > 1 ? "s" : ""} aujourd'hui`} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className={cx("ignition__diamond", i < done && "ignition__diamond--on")} />
      ))}
    </span>
  );
}

/** `busy` : l'écran demandé se charge encore, l'ancien reste affiché. */
export function Shell({ route, busy, children }: { route: Route; busy: boolean; children: ReactNode }) {
  const asking = useStore(boost);
  const [more, setMore] = useState(false);
  const section = route.segments[0] ?? "";
  const isActive = (item: NavItem) => item.to === section;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      if (shortcut || (event.key === "/" && !typing(event.target) && !document.querySelector("dialog[open]"))) {
        event.preventDefault();
        openBoost();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointermove", followPointer, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointermove", followPointer);
    };
  }, []);
  useEffect(() => setMore(false), [route.path]);
  const { update } = useStore(install);
  useEffect(() => {
    if (update) toast("Une nouvelle version est prête. Elle s'ouvrira au prochain lancement.", "info");
  }, [update]);

  return (
    <div className="shell">
      <Ambience />
      <div className="titlebar" aria-hidden />
      <a className="skip" href="#contenu" onClick={(event) => {
        // L'adresse sert à la navigation : on déplace le focus sans la changer.
        event.preventDefault();
        document.getElementById("contenu")?.focus();
      }}>
        Aller au contenu
      </a>
      <aside className="side">
        <a className="side__brand" href={href("")} aria-label="Pokboost, accueil">
          <Logo size={27} />
          <span className="nav__label">Pokboost</span>
          <Ignition />
        </a>
        <button type="button" className="side__search" onClick={openBoost} title="Chercher ou calculer (Ctrl + K)">
          <SearchIcon size={16} aria-hidden />
          <span className="nav__label grow">Demander</span>
          <kbd className="nav__label">Ctrl K</kbd>
        </button>
        <nav className="nav" aria-label="Navigation principale">
          {NAV.map((group) => (
            <div key={group.title ?? "accueil"} className="nav__group">
              {group.title && <span className="nav__title">{group.title}</span>}
              {group.items.map((item) => (
                <NavLink key={item.to} item={item} active={isActive(item)} />
              ))}
            </div>
          ))}
        </nav>
        <div className="side__foot">
          <Activity />
          <nav aria-label="Outils de l'application">
            <NewVersion />
            {NAV_FOOT.map((item) => (
              <NavLink key={item.to} item={item} active={isActive(item)} />
            ))}
          </nav>
        </div>
      </aside>

      <main id="contenu" className="main" tabIndex={-1} aria-busy={busy}>
        <RoomAlert />
        {children}
      </main>

      <nav className="dock" aria-label="Navigation mobile">
        {DOCK.map((to) => {
          const item = ALL_ITEMS.find((candidate) => candidate.to === to)!;
          return <NavLink key={to} item={item} active={isActive(item)} />;
        })}
        <button type="button" className="nav__link" aria-haspopup="dialog" aria-current={!DOCK.includes(section) ? "page" : undefined} onClick={() => setMore(true)}>
          <MoreHorizontal size={18} aria-hidden />
          <span className="nav__label">Plus</span>
        </button>
      </nav>

      {more && (
        <Dialog title="Tous les écrans" onClose={() => setMore(false)}>
          <div className="stack">
            <Button icon={SearchIcon} block onClick={() => { setMore(false); openBoost(); }}>
              Chercher ou calculer
            </Button>
            {[...NAV, { title: "Application", items: NAV_FOOT }].map((group) => (
              <div key={group.title ?? "accueil"} className="nav__group">
                {group.title && <span className="nav__title">{group.title}</span>}
                <div className="sheet">
                  {group.items.map((item) => (
                    <NavLink key={item.to} item={item} active={isActive(item)} onClick={() => setMore(false)} />
                  ))}
                </div>
              </div>
            ))}
            <NewVersion />
            <Activity />
          </div>
        </Dialog>
      )}
      {asking && <Search onClose={() => boost.set(false)} />}
      <Toasts />
    </div>
  );
}
