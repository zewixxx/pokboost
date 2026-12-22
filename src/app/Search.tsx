import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Calculator, Contrast, CornerDownLeft, Dumbbell, Grid3x3, HelpCircle, Moon, Scale, Sun, Target, Type, Volume2, Wind, X, Zap, type LucideIcon } from "lucide-react";
import { chartsForQuestion } from "../core/ask/answers";
import { understand, type Question } from "../core/ask/understand";
import { MODULES } from "../core/courses";
import { CHARTS, type ChartGame } from "../core/preflop/charts";
import { describeChart } from "../core/training/preflop";
import { settings, updateSettings, useSettings } from "../data/settings";
import { openEquity } from "../features/solver/request";
import { openPushFold } from "../features/tournament/request";
import { DRILLS } from "../features/training/drills";
import { Dialog } from "../ui/Dialog";
import { GLOSSARY, type GlossaryKey } from "../ui/glossary";
import { Answer } from "./Answer";
import { find, searchable, type Searchable } from "./find";
import { Logo } from "./Logo";
import { ALL_ITEMS, SUBPAGES } from "./nav";
import { navigate } from "./router";

interface Choice {
  label: string;
  detail: string;
  icon: LucideIcon;
  run: () => void;
}
type Entry = Choice & Searchable;

const entry = (choice: Choice, keywords = ""): Entry => ({ ...choice, ...searchable(choice.label, `${choice.detail} ${keywords}`) });
const page = (to: string, label: string, detail: string, icon: LucideIcon, keywords = ""): Entry => entry({ label, detail, icon, run: () => navigate(to) }, keywords);
const toggle = (label: string, icon: LucideIcon, run: () => void, keywords: string): Entry => entry({ label, detail: "Réglage immédiat", icon, run }, keywords);

/** Dans l'ordre d'importance : à pertinence égale, un écran passe avant une leçon, une leçon avant un mot. */
const INDEX: Entry[] = [
  ...ALL_ITEMS.map(({ to, label, icon, keywords }) => page(to, label, "Écran", icon, keywords)),
  ...SUBPAGES.map(({ to, label, parent, icon, keywords }) => page(to, label, parent, icon, keywords)),
  toggle("Passer en thème clair", Sun, () => updateSettings({ theme: "clair" }), "mode jour blanc lumineux"),
  toggle("Passer en thème sombre", Moon, () => updateSettings({ theme: "sombre" }), "mode nuit noir dark"),
  toggle("Jeu à quatre couleurs", Contrast, () => updateSettings({ fourColors: !settings.get().fourColors }), "carreaux bleus trefles verts cartes"),
  toggle("Texte plus grand", Type, () => updateSettings({ largeText: !settings.get().largeText }), "taille lisible police"),
  toggle("Effets visuels", Wind, () => updateSettings({ effects: settings.get().effects === "calmes" ? "complets" : "calmes" }), "animations calmes mouvement lumiere batterie lent"),
  toggle("Sons de la table", Volume2, () => updateSettings({ sounds: !settings.get().sounds }), "bruit volume muet vibration"),
  ...DRILLS.map(({ id, title, text }) => page(`entrainement/${id}`, title, `Exercice · ${text}`, Dumbbell)),
  ...MODULES.flatMap((module) => module.lessons.map((lesson) => page(`cours/${lesson.id}`, lesson.title, `Cours · ${module.title}`, BookOpen, lesson.goal))),
  ...Object.entries(GLOSSARY).map(([word, text]) => page(`aide/glossaire?mot=${encodeURIComponent(word)}`, word, text, HelpCircle)),
  ...CHARTS.map((chart) => page(`ranges?tableau=${chart.id}`, describeChart(chart), "Tableau préflop", Grid3x3)),
];

const EXAMPLES = ["as roi contre dames", "pot 30 mise 15", "A9s au bouton", "K8s 10 bb petite blinde", "tirage couleur", "22+ A9s+ KQo"];

const bare = (text: string) => text.normalize("NFD").replace(/\p{M}|[^\p{L}\p{N}$]/gu, "").toLowerCase();
const WORDS = new Map(Object.keys(GLOSSARY).map((word) => [bare(word), word as GlossaryKey]));

/** Où aller plus loin que la réponse : l'écran qui sait tout faire, déjà rempli. */
function followUp(question: Question, game: ChartGame): Choice {
  const go = (label: string, detail: string, icon: LucideIcon, to: string): Choice => ({ label, detail, icon, run: () => navigate(to) });
  switch (question.kind) {
    case "equite":
      return {
        label: "Voir le détail",
        detail: "Dans Équité, avec les cartes à venir et les mains finales",
        icon: Scale,
        run: () => openEquity({ board: question.board, ranges: question.sides.map((side) => (side === "random" ? "" : side)) }),
      };
    case "cotes":
      return go("S'entraîner aux cotes", "Exercice de calcul rapide", Calculator, "entrainement/cotes");
    case "outs":
      return go("S'entraîner à compter les outs", "Exercice de calcul rapide", Target, "entrainement/outs");
    case "tapis":
      return { label: "Voir toute la range", detail: "Dans Tournoi, avec les mêmes tapis", icon: Zap, run: () => openPushFold(question) };
    case "preflop": {
      const chart = question.hero ? chartsForQuestion(question, game)[0]?.chart : undefined;
      return go(chart ? "Voir le tableau complet" : "Voir les tableaux", "Dans Ranges", Grid3x3, chart ? `ranges?tableau=${chart.id}` : "ranges");
    }
    case "range":
      return { label: "Calculer son équité", detail: "Dans Équité, contre n'importe quelle main", icon: Scale, run: () => openEquity({ board: [], ranges: [question.notation, ""] }) };
    case "spr":
      return go("Lire la définition", "Dans le glossaire", HelpCircle, "aide/glossaire?mot=SPR");
  }
}

/** La barre Boost (Ctrl + K) : elle calcule la réponse à une question de poker, et trouve écrans, leçons, mots et réglages. */
export function Search({ onClose }: { onClose: () => void }) {
  const { game } = useSettings();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const question = useMemo(() => understand(query), [query]);
  const word = question ? undefined : WORDS.get(bare(query));
  const results = useMemo<Choice[]>(() => {
    const found = query.trim() ? find(INDEX, query, question ? 4 : 12) : INDEX.slice(1, 5);
    return question ? [followUp(question, game), ...found] : found;
  }, [query, question, game]);
  useEffect(() => {
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView?.({ block: "nearest" });
  }, [active]);
  const type = (text: string) => {
    setQuery(text);
    setActive(0);
    input.current?.focus();
  };
  const open = (choice?: Choice) => {
    if (!choice) return;
    onClose();
    choice.run();
  };
  return (
    <Dialog title="Barre Boost" bar onClose={onClose}>
      <label className="boost__field">
        <Logo size={26} />
        <span className="sr-only">Question ou mot à chercher</span>
        <input
          ref={input}
          className="boost__input"
          role="combobox"
          autoFocus
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          value={query}
          placeholder="Demande un calcul, un écran, un mot…"
          aria-expanded={results.length > 0}
          aria-controls="resultats-recherche"
          aria-activedescendant={results.length ? `resultat-${active}` : undefined}
          onChange={(event) => type(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") setActive((index) => Math.min(results.length - 1, index + 1));
            else if (event.key === "ArrowUp") setActive((index) => Math.max(0, index - 1));
            else if (event.key === "Enter") open(results[active]);
            else return;
            event.preventDefault();
          }}
        />
        <button type="button" className="boost__close" aria-label="Fermer" title="Fermer" onClick={onClose}>
          <X size={18} aria-hidden />
        </button>
      </label>

      {question && <Answer question={question} />}
      {word && (
        <section className="reply" aria-live="polite" aria-label="Définition">
          <h3 className="reply__title">{word}</h3>
          <p className="reply__definition">{GLOSSARY[word]}</p>
        </section>
      )}
      {!query.trim() && (
        <div className="boost__examples">
          <span className="small muted">Essaie par exemple :</span>
          <div className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
            {EXAMPLES.map((example) => (
              <button key={example} type="button" className="chip" onClick={() => type(example)}>
                {example}
              </button>
            ))}
          </div>
        </div>
      )}

      {results.length > 0 ? (
        <ul ref={list} id="resultats-recherche" className="results" role="listbox" aria-label="Résultats">
          {results.map((item, i) => (
            <li key={`${item.label}-${item.detail}`} id={`resultat-${i}`} role="option" aria-selected={i === active} className="results__item" onMouseEnter={() => setActive(i)} onClick={() => open(item)}>
              <span className="results__icon">
                <item.icon size={17} aria-hidden />
              </span>
              <span className="results__text">
                <span className="strong">{item.label}</span>
                <span className="muted small truncate">{item.detail}</span>
              </span>
              <CornerDownLeft className="results__enter" size={15} aria-hidden />
            </li>
          ))}
        </ul>
      ) : (
        !word && (
          <p className="boost__empty muted small" role="status">
            Rien trouvé. Essaie un mot plus court, ou une question comme « AK contre QQ ».
          </p>
        )
      )}
    </Dialog>
  );
}
