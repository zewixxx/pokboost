import { useMemo, useState } from "react";
import { ArrowRight, FileUp, Flame, GraduationCap, Search, Sparkles, Spade } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { openBoost } from "../../app/boost";
import { Page } from "../../app/Page";
import { href } from "../../app/router";
import { decisionScore, findLeaks } from "../../core/analysis/leaks";
import { ROOM_NAMES } from "../../core/hand/types";
import { summarize } from "../../core/stats/aggregate";
import { dayPoints, streak } from "../../core/training/memory";
import { exampleLoading, loadExample } from "../../data/example";
import { useLibrary } from "../../data/library";
import { today, useTraining } from "../../data/personal";
import { countMistakes } from "../../core/training/mistakes";
import { decisionsFor, sourceOf, SOURCE_LABEL, useMistakes, useSources } from "../../data/scope";
import { updateSettings, useSettings, type MainGame, type PlayerLevel } from "../../data/settings";
import { useStore } from "../../data/store";
import { Button, LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { fmt, gainTone, longDate, signedBb } from "../../ui/format";
import { Alert, Badge, Card, Progress, Stat } from "../../ui/Layout";
import { useHeat } from "../../ui/motion";
import { Term } from "../../ui/Popover";
import { TablesButton } from "../tables/TablesButton";
import { Core } from "./Core";
import { programme, type Step } from "./programme";

const LEVELS: { value: PlayerLevel; title: string; text: string }[] = [
  { value: "debutant", title: "Je débute", text: "Je connais les règles, ou presque." },
  { value: "intermediaire", title: "Je joue régulièrement", text: "Je veux des bases solides et moins d'erreurs." },
  { value: "avance", title: "Je gagne déjà", text: "Je cherche à progresser et à exploiter." },
];
const GAMES: { value: MainGame; title: string; text: string }[] = [
  { value: "cash", title: "Cash game", text: "Tapis de 100 bb, on recave." },
  { value: "mtt", title: "Tournois", text: "Multi-tables et Sit & Go." },
  { value: "spin", title: "Expresso / Spin", text: "Trois joueurs, rapide." },
];
const GOALS = [
  { value: 10, title: "5 minutes", text: "Une dizaine de questions." },
  { value: 20, title: "15 minutes", text: "Une leçon et un exercice." },
  { value: 40, title: "30 minutes", text: "Leçon, exercices et partie." },
];

function Choice<T>({ legend, options, value, onChange }: { legend: string; options: { value: T; title: string; text: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div className="grid" style={{ "--min": "190px", "--gap": "var(--s2)" } as React.CSSProperties}>
        {options.map((option) => (
          <button key={option.title} type="button" className="tile" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
            <span>
              <span className="tile__title" style={{ display: "block" }}>{option.title}</span>
              <span className="tile__text">{option.text}</span>
            </span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Première visite : trois choix, modifiables plus tard dans les réglages. Chaque réponse allume un carreau. */
function Welcome() {
  const settings = useSettings();
  const [lit, setLit] = useState({ level: false, game: false, goal: false });
  const answered = Object.values(lit).filter(Boolean).length;
  useHeat(0.2 + answered * 0.22);
  const [level, setLevel] = useState(settings.level);
  const [game, setGame] = useState(settings.game);
  const [goal, setGoal] = useState(settings.dailyGoal);
  return (
    <Page
      title="Deviens un meilleur joueur de poker"
      lead="Cours, exercices, parties contre des adversaires simulés, analyse de tes mains et solveur. Tout est gratuit, sans compte, et tes données restent sur ton appareil."
    >
      <div className="welcome">
        <Card>
          <Choice legend="Où en es-tu ?" options={LEVELS} value={level} onChange={(value) => { setLevel(value); setLit((on) => ({ ...on, level: true })); }} />
          <Choice legend="Que joues-tu surtout ?" options={GAMES} value={game} onChange={(value) => { setGame(value); setLit((on) => ({ ...on, game: true })); }} />
          <Choice legend="Combien de temps par jour ?" options={GOALS} value={goal} onChange={(value) => { setGoal(value); setLit((on) => ({ ...on, goal: true })); }} />
          <div className="row row--between">
            <span className="small muted">Tu pourras tout changer dans les réglages.</span>
            <Button variant="boost" size="lg" iconEnd={ArrowRight} onClick={() => updateSettings({ level, game, dailyGoal: goal, onboarded: true })}>
              Commencer
            </Button>
          </div>
        </Card>
        <Core done={[lit.level, lit.game, lit.goal]} heat={answered / 3} />
      </div>
    </Page>
  );
}

function ImportInvite() {
  const loading = useStore(exampleLoading);
  return (
    <Card title="Analyse tes propres mains">
      <p className="soft">
        Importe l'historique de ta room : l'application relit chaque décision, mesure ce qu'elle t'a coûté et trouve les erreurs qui se répètent.
      </p>
      <div className="row">
        <LinkButton to="importer" variant="primary" icon={FileUp}>
          Importer mes mains
        </LinkButton>
        <Button icon={Sparkles} busy={loading} onClick={() => void loadExample()}>
          Essayer avec une session d'exemple
        </Button>
      </div>
      <p className="small muted">Rooms lues : {ROOM_NAMES}.</p>
    </Card>
  );
}

const NAMES: Record<Step["id"], string> = { echauffement: "Échauffement", lecon: "Leçon", pratique: "Pratique" };

/** Une étape du jour : un carreau à allumer. */
function StepCard({ step, next }: { step: Step; next: boolean }) {
  return (
    <a className={cx("step", step.done && "step--done", next && "step--next")} href={href(step.to)}>
      <span className="step__mark" aria-hidden />
      <span className="step__body">
        <span className="step__kind">
          {NAMES[step.id]} <span className="muted">{step.done ? "fait" : `${step.minutes} min`}</span>
        </span>
        <span className="step__title">{step.title}</span>
        <span className="step__text">{step.text}</span>
      </span>
    </a>
  );
}

function Today() {
  const settings = useSettings();
  const memory = useTraining();
  const { rows, decisions, marks } = useLibrary();
  const { preferred, counts } = useSources();
  const key = today();

  const mine = useMemo(() => rows.filter((row) => sourceOf(row.room) === preferred), [rows, preferred]);
  const { winRate, net } = useMemo(() => summarize(mine), [mine]);
  // Séparé des gains : ceci est refait à chaque avancée de l'analyse de fond.
  const { score, leak } = useMemo(() => {
    const all = decisionsFor(mine, decisions);
    return { score: decisionScore(all), leak: findLeaks(all, mine.length)[0] };
  }, [mine, decisions]);
  const worstHand = useMemo(() => {
    let worst: { id: string; loss: number } | null = null;
    for (const row of mine) {
      const record = decisions.get(row.id);
      if (record && record.evLoss > (worst?.loss ?? 0.5) && !marks.get(row.id)?.note) worst = { id: row.id, loss: record.evLoss };
    }
    return worst?.id ?? null;
  }, [mine, decisions, marks]);

  const mistakes = countMistakes(useMistakes(), Date.now());
  const points = Math.floor(dayPoints(memory.days[key]));
  const progress = Math.min(1, points / settings.dailyGoal);
  useHeat(0.16 + progress * 0.7);

  const steps = programme({ memory, settings, today: key, now: Date.now(), worstHand, mistakes: mistakes.due + mistakes.fresh });
  const days = streak(memory, new Date(), settings.dailyGoal);
  const next = steps.find((step) => !step.done);
  const lessons = Object.keys(memory.lessons).length;

  return (
    <Page title="Aujourd'hui" lead={longDate(new Date().toISOString())} actions={<TablesButton />}>
      <button type="button" className="boost-door" onClick={openBoost}>
        <Search size={17} aria-hidden /> Demande un calcul, un écran, un mot…
      </button>
      <section className="hero" aria-label="Ton programme du jour">
        <div className="hero__body">
          <h2 className="hero__title">{next ? next.title : "Tout est allumé."}</h2>
          <p className="hero__text">{next ? next.text : "Ton programme du jour est fini. Reviens demain, ou continue librement."}</p>
          <div className="row">
            <LinkButton to={next?.to ?? "jouer"} variant="boost" size="lg" iconEnd={ArrowRight}>
              {next ? (points === 0 ? "Commencer" : "Continuer") : "Jouer une partie"}
            </LinkButton>
            <LinkButton to="cours" size="lg" variant="ghost" icon={GraduationCap}>
              {lessons ? `${lessons} ${lessons > 1 ? "leçons finies" : "leçon finie"}` : "Voir les cours"}
            </LinkButton>
            {next && (
              <LinkButton to="jouer" size="lg" variant="ghost" icon={Spade} className="only-wide">
                Jouer
              </LinkButton>
            )}
          </div>
          <div className="hero__goal">
            <div className="row row--between row--nowrap">
              <span className="small soft">
                <strong className="hero__points num">{points}</strong> / {settings.dailyGoal} points aujourd'hui
              </span>
              <Badge tone={days > 0 ? "hot" : "neutral"} icon={Flame} title="Une question vaut 1 point, une leçon 10.">
                {days > 0 ? `${days} ${days > 1 ? "jours" : "jour"} de suite` : "Nouvelle série"}
              </Badge>
            </div>
            <Progress value={points} max={settings.dailyGoal} label="Objectif du jour" />
          </div>
        </div>
        <Core done={steps.map((step) => step.done)} heat={progress} />
        <ol className="steps">
          {steps.map((step) => (
            <li key={step.id}>
              <StepCard step={step} next={step === next} />
            </li>
          ))}
        </ol>
      </section>

      {mine.length === 0 ? (
        <ImportInvite />
      ) : (
        <section className="stack" aria-labelledby="bilan">
          <div className="row row--between">
            <h2 id="bilan" className="card__title">
              Ton jeu en bref
            </h2>
            <span className="small muted">
              {SOURCE_LABEL[preferred]} · {fmt(mine.length, 0)} mains
            </span>
          </div>
          <div className="stats">
            <Stat
              label={<Term word="bb/100">Gain pour 100 mains</Term>}
              value={signedBb(winRate)}
              tone={gainTone(winRate)}
              note={mine.length < 5000 ? "Trop peu de mains pour conclure" : `${signedBb(net, 0)} au total`}
            />
            <Stat label="Qualité de décision" value={score === null ? "—" : `${fmt(score, 0)} / 100`} note="Indépendante des cartes reçues" />
            <Stat
              label="Fuite principale"
              value={leak ? signedBb(-leak.cost) : "Aucune"}
              note={leak ? `${leak.title}, pour 100 mains` : "Rien qui se répète pour l'instant"}
            />
          </div>
          <div className="row">
            {leak && (
              <LinkButton to="stats/fuites" variant="primary" iconEnd={ArrowRight}>
                Travailler cette fuite
              </LinkButton>
            )}
            <LinkButton to="mains">Voir mes mains</LinkButton>
          </div>
          {counts.reelles === 0 && (
            <Alert tone="info" action={<LinkButton to="importer" size="sm">Importer</LinkButton>}>
              Ces chiffres viennent de la {preferred === "exemple" ? "session d'exemple" : "table d'entraînement"}. Importe tes mains pour voir les tiens.
            </Alert>
          )}
        </section>
      )}
    </Page>
  );
}

export default function HomePage(_: PageRoute) {
  return useSettings().onboarded ? <Today /> : <Welcome />;
}
