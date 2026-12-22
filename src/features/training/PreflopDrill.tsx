import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { cardsToString } from "../../core/cards";
import { CLASS_NAME } from "../../core/combos";
import { CHARTS, type ChartGame, type ChartSituation, type ChartSpec } from "../../core/preflop/charts";
import { ACTION_LABEL, chartOptions, chartsFor, dealClass, describeChart, gradeOptions, preflopQuestion, type DrillAction, type PreflopQuestion } from "../../core/training/preflop";
import type { Rng } from "../../core/rng";
import { answered, training } from "../../data/personal";
import { useSettings } from "../../data/settings";
import { share } from "../../ui/format";
import { Alert, Empty } from "../../ui/Layout";
import { LinkButton } from "../../ui/Button";
import { Segmented } from "../../ui/Fields";
import { ChartGrid } from "../../ui/poker/ChartGrid";
import { ACTION_COLOR } from "../../ui/poker/RangeGrid";
import { TableScene } from "../../ui/poker/TableScene";
import { Page } from "../../app/Page";
import { Answers, DrillFrame, VerdictBanner } from "./DrillFrame";
import { DRILLS, REVIEW } from "./drills";
import { chartScene } from "./scene";
import { useRng, useRound } from "./useRound";

const GAMES: { value: ChartGame; label: string }[] = [
  { value: "cash", label: "Cash game" },
  { value: "mtt", label: "Tournoi" },
  { value: "spin", label: "Expresso" },
];
const SITUATIONS: { value: ChartSituation; label: string }[] = [
  { value: "ouverture", label: "Ouvrir" },
  { value: "face-ouverture", label: "Défendre" },
  { value: "face-3bet", label: "Face au 3-bet" },
  { value: "face-limp", label: "Face au limp" },
];

const actionName = (action: DrillAction, situation: ChartSituation): string =>
  action === "raise" && situation === "face-ouverture" ? "Sur-relancer" : action === "raise" && situation === "face-3bet" ? "Relancer (4-bet)" : ACTION_LABEL[action];

/** Questions ratées dont l'heure est venue, les plus anciennes d'abord. */
const dueItems = (): string[] => {
  const now = Date.now();
  return Object.entries(training.get().items)
    .filter(([key, item]) => /^.+:\d+$/.test(key) && item.due <= now && item.box < 5 && item.good < item.seen)
    .sort(([, a], [, b]) => a.due - b.due)
    .map(([key]) => key);
};

function questionFrom(key: string, rng: Rng): PreflopQuestion | null {
  const at = key.lastIndexOf(":");
  const chart = CHARTS.find((item) => item.id === key.slice(0, at));
  const handClass = Number(key.slice(at + 1));
  return chart && handClass < 169 ? { kind: "tableau", id: key, chart, handClass, cards: dealClass(rng, handClass), options: chartOptions(chart, handClass) } : null;
}

/** Révision des mains ratées, ou invitation à s'entraîner quand il n'y en a pas. */
export function ReviewDrill() {
  const [queue, setQueue] = useState(dueItems);
  if (queue.length === 0)
    return (
      <Page title={REVIEW.title} lead={REVIEW.text} back={{ to: "entrainement", label: "Entraînement" }}>
        <Empty icon={RotateCcw} title="Rien à revoir pour l'instant" action={<LinkButton to="entrainement/preflop" variant="primary">Faire une série préflop</LinkButton>}>
          Les mains ratées à l'entraînement préflop apparaîtront ici, quelques minutes puis quelques jours plus tard.
        </Empty>
      </Page>
    );
  return <PreflopDrill key={queue[0]} review={queue.slice(0, 20)} onRestart={() => setQueue(dueItems())} />;
}

interface PreflopDrillProps {
  /** Questions précises à poser, au lieu d'un tirage. */
  review?: readonly string[];
  onRestart?: () => void;
  /** Un seul tableau à travailler. */
  only?: ChartSpec;
}

export function PreflopDrill({ review, onRestart, only }: PreflopDrillProps) {
  const settings = useSettings();
  const rng = useRng();
  const [game, setGame] = useState<ChartGame>(settings.game);
  const [situations, setSituations] = useState<ChartSituation[]>(["ouverture", "face-ouverture", "face-3bet", "face-limp"]);
  const available = SITUATIONS.filter((item) => chartsFor({ games: [game], situations: [item.value] }).length > 0);

  const make = (index: number, nextGame: ChartGame, nextSituations: ChartSituation[], previous?: string): PreflopQuestion => {
    const due = review?.[index] ? questionFrom(review[index], rng) : null;
    if (due) return due;
    const charts = only ? [only] : chartsFor({ games: [nextGame], situations: nextSituations });
    return preflopQuestion(rng, charts.length ? charts : chartsFor({ games: [nextGame], situations: ["ouverture"] }), training.get(), Date.now(), previous);
  };
  const [question, setQuestion] = useState(() => make(0, game, situations));
  const [chosen, setChosen] = useState<number | null>(null);
  const draw = (index: number, nextGame = game, nextSituations = situations) => {
    setChosen(null);
    setQuestion(make(index, nextGame, nextSituations, question.id));
  };
  const round = useRound((index) => (index === 0 && onRestart ? onRestart() : draw(index)), review?.length ?? 10);
  const scene = useMemo(() => chartScene(question.chart, question.cards), [question]);

  const { chart } = question;
  const grade = chosen === null ? null : gradeOptions(question.options, question.options[chosen].action);
  const choose = (index: number) => {
    if (chosen !== null) return;
    const result = gradeOptions(question.options, question.options[index].action);
    const good = result.verdict !== "faux";
    setChosen(index);
    answered({ item: question.id, topic: chart.id, good });
    round.record({ verdict: result.verdict, recap: `${CLASS_NAME[question.handClass]} — ${describeChart(chart)} ${actionName(result.best.action, chart.situation)} (${share(result.best.frequency)}).` });
  };

  return (
    <DrillFrame
      drill={review ? REVIEW : DRILLS[0]}
      round={round}
      settings={
        only ? (
          <LinkButton size="sm" to="entrainement/preflop">
            S'entraîner sur tous les tableaux
          </LinkButton>
        ) : !review && (
          <>
            <Segmented
              label="Format"
              value={game}
              options={GAMES}
              onChange={(value) => {
                setGame(value);
                if (!round.answered) draw(round.answers.length, value);
              }}
            />
            {available.map((item) => {
              const on = situations.includes(item.value);
              return (
                <button
                  key={item.value}
                  type="button"
                  className="chip"
                  aria-pressed={on}
                  onClick={() => {
                    const next = on ? situations.filter((value) => value !== item.value) : [...situations, item.value];
                    // Il faut toujours au moins une situation.
                    if (!available.some((other) => next.includes(other.value))) return;
                    setSituations(next);
                    if (!round.answered) draw(round.answers.length, game, next);
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </>
        )
      }
      feedback={
        grade && (
          <>
            <VerdictBanner verdict={grade.verdict}>
              {grade.verdict === "accepte"
                ? `La référence le fait aussi, ${share(grade.played.frequency)} du temps.`
                : grade.best.frequency > 0.98
                  ? `${CLASS_NAME[question.handClass]} : toujours ${actionName(grade.best.action, chart.situation).toLowerCase()} ici.`
                  : `${CLASS_NAME[question.handClass]} : ${question.options.filter((option) => option.frequency > 0.02).map((option) => `${actionName(option.action, chart.situation).toLowerCase()} ${share(option.frequency)}`).join(", ")}.`}
            </VerdictBanner>
            <ChartGrid chart={chart} label={`Tableau : ${describeChart(chart)}`} marked={question.handClass} />
            {chart.note && <p className="small soft">{chart.note}</p>}
            <p className="small muted">
              Taille conseillée : {chart.sizing}.{" "}
              <a className="link" href={`#/ranges?tableau=${chart.id}`}>
                Ouvrir le tableau
              </a>
            </p>
          </>
        )
      }
    >
      <TableScene seats={scene.seats} board={[]} pot={scene.pot} caption={scene.caption} showBoard={false} />
      <h2 className="drill__prompt">
        {describeChart(chart)} <span className="sr-only">Ta main : {cardsToString(question.cards)}.</span> Que fais-tu ?
      </h2>
      <Answers
        inline
        chosen={chosen}
        good={chosen === null ? [] : question.options.flatMap((option, i) => (option.frequency >= 0.25 || option === grade?.best ? [i] : []))}
        onChoose={choose}
        options={question.options.map((option) => ({ label: actionName(option.action, chart.situation), color: ACTION_COLOR[option.action] }))}
      />
      {chart.game === "spin" && chart.headsUp && <Alert>En duel, le bouton paie la petite blinde et parle en premier avant le flop.</Alert>}
    </DrillFrame>
  );
}
