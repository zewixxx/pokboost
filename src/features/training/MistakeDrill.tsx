import { useState, type ReactNode } from "react";
import { FileUp, Layers, Repeat } from "lucide-react";
import { leakTitle, planFor } from "../../core/analysis/leaks";
import { optionLabel } from "../../core/analysis/postflop";
import type { DecisionReview, ReviewOption } from "../../core/analysis/types";
import { cardsLabel } from "../../core/cards";
import { classOf } from "../../core/combos";
import { POSITION_LABEL } from "../../core/hand/positions";
import { BOARD_SIZE, FORMAT_LABEL, STREET_LABEL, STREETS, type Hand } from "../../core/hand/types";
import { CHARTS } from "../../core/preflop/charts";
import { gradeAnswer, playedOption, questionLabel } from "../../core/training/decision";
import { countMistakes, nextDue, SERIES, type Mistake } from "../../core/training/mistakes";
import { describeChart, type Verdict } from "../../core/training/preflop";
import { analyst } from "../../data/analyst";
import { answered } from "../../data/personal";
import { useStore } from "../../data/store";
import { Page } from "../../app/Page";
import { LinkButton } from "../../ui/Button";
import { bb, plural, shortDate, signedBb } from "../../ui/format";
import { Empty } from "../../ui/Layout";
import { ChartGrid } from "../../ui/poker/ChartGrid";
import { ACTION_COLOR } from "../../ui/poker/RangeGrid";
import { TableScene } from "../../ui/poker/TableScene";
import { capital, Facts, Options, Source } from "../hands/DecisionPanel";
import { actionText, seatsAt } from "../hands/replay";
import { Answers, DrillFrame, VerdictBanner } from "./DrillFrame";
import { REPLAY } from "./drills";
import { useMistakeSeries, type Question } from "./useMistakeSeries";
import { useRound } from "./useRound";

/** Question posée : rue, position et prix à payer. Le pot et les mises se lisent sur la table. */
function prompt(hand: Hand, { street, actionIndex, toCall }: DecisionReview): string {
  const before = hand.actions.slice(0, actionIndex);
  const opened = street !== "preflop" || before.some(({ type }) => type === "raise");
  const limped = before.some(({ type }) => type === "call");
  const what = !opened ? (limped ? "personne n'a relancé" : "personne n'est entré avant toi") : toCall > 0.005 ? `${bb(toCall)} à payer` : "tu peux checker";
  return `${STREET_LABEL[street]}, ${POSITION_LABEL[hand.players[hand.hero].position].toLowerCase()} : ${what}. Que fais-tu ?`;
}

/** Les rues d'avant : la table ne montre que celle en cours. Un joueur qui passe sans avoir joué n'apprend rien, on le tait. */
function Story({ hand, review }: { hand: Hand; review: DecisionReview }) {
  const before = hand.actions.slice(0, review.actionIndex);
  const involved = new Set(before.filter(({ type }) => type !== "fold" && type !== "check").map(({ player }) => player));
  const streets = STREETS.slice(0, STREETS.indexOf(review.street));
  if (!streets.length) return null;
  return (
    <ul className="story" aria-label="Déroulé avant cette rue">
      {streets.map((street) => (
        <li key={street}>
          <strong>
            {STREET_LABEL[street]}
            {street !== "preflop" && ` ${cardsLabel(hand.board.slice(0, BOARD_SIZE[street]))}`}
          </strong>{" "}
          {before
            .filter((action) => action.street === street && (action.type !== "fold" || involved.has(action.player)))
            .map((action) => (action.player === hand.hero ? `tu ${actionText(action, true)}` : `${hand.players[action.player].position} ${actionText(action)}`))
            .join(", ")}
        </li>
      ))}
    </ul>
  );
}

/** Ce que tu avais fait en vrai, face à la réponse d'aujourd'hui. */
function comment({ review, key }: Question, option: ReviewOption, verdict: Verdict, best: ReviewOption): { title?: string; text: string } {
  const name = (item: ReviewOption) => optionLabel(item, review.pot);
  const real = `En vrai, tu avais choisi de ${name(playedOption(review)!)}`;
  if (!key) {
    if (option.played) return { text: "C'était un bon coup, glissé dans la série : tu avais fait le même choix en vrai." };
    return { text: verdict === "faux" ? `C'était un bon coup. ${real}, et tu avais raison.` : `C'était un bon coup. ${real}, et c'était bien aussi.` };
  }
  const cost = `coûté environ ${bb(review.evLoss)}`;
  if (option.played) return { title: "Même erreur qu'en vrai", text: `Le mieux était de ${name(best)}. Ce choix t'a ${cost}.` };
  return { text: `${verdict === "faux" ? `Le mieux était de ${name(best)}. ` : ""}${real}, ce qui t'a ${cost}.` };
}

function Correction({ question, option }: { question: Question; option: ReviewOption }) {
  const { hand, review } = question;
  const { verdict, best } = gradeAnswer(review, option);
  const { title, text } = comment(question, option, verdict, best);
  const chart = review.chartId ? CHARTS.find((item) => item.id === review.chartId) : undefined;
  return (
    <>
      <VerdictBanner verdict={verdict} title={title}>
        {text}
      </VerdictBanner>
      <p className="soft">{review.detail}</p>
      <Facts review={review} />
      <Options review={review} playedLabel="En vrai" answer={option.played ? undefined : option} />
      {chart && <ChartGrid chart={chart} label={`Tableau : ${describeChart(chart)}`} marked={classOf(...hand.players[hand.hero].cards!)} />}
      <div>
        <LinkButton to={`mains/${encodeURIComponent(hand.id)}`} size="sm" icon={Layers}>
          Revoir la main entière
        </LinkButton>
      </div>
      <Source hand={hand} review={review} />
    </>
  );
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** « dans 20 min », « demain », « dans 3 jours ». */
function until(when: number, now: number): string {
  const left = when - now;
  if (left < HOUR) return `dans ${Math.max(1, Math.round(left / MINUTE))} min`;
  if (left < 12 * HOUR) return `dans ${Math.round(left / HOUR)} h`;
  const days = Math.max(1, Math.round(left / (24 * HOUR)));
  return days === 1 ? "demain" : `dans ${days} jours`;
}

/** Rien à rejouer : pas de mains, pas d'erreur, ou tout est à jour. */
function Nothing({ mistakes, empty, filtered, settings }: { mistakes: readonly Mistake[]; empty: boolean; filtered: boolean; settings: ReactNode }) {
  const { running } = useStore(analyst);
  const { learned } = countMistakes(mistakes, Date.now());
  const next = nextDue(mistakes);
  let title = "Aucune erreur à rejouer";
  let text = "Tes décisions analysées ne contiennent pas d'erreur. Reviens après ta prochaine session.";
  let action = (
    <LinkButton to="entrainement" variant="primary">
      Autres exercices
    </LinkButton>
  );
  if (empty) {
    title = "Importe d'abord tes mains";
    text = "L'application y cherche tes décisions ratées, puis te les repose ici sans la réponse.";
    action = (
      <LinkButton to="importer" variant="primary" icon={FileUp}>
        Importer mes mains
      </LinkButton>
    );
  } else if (running && !mistakes.length) {
    title = "Analyse en cours";
    text = "Tes erreurs apparaîtront ici dès qu'elles seront trouvées.";
  } else if (mistakes.length) {
    title = "Tout est à jour";
    text = [next !== null && `La prochaine erreur à revoir arrive ${until(next, Date.now())}.`, learned > 0 && `${plural(learned, "erreur acquise", "erreurs acquises")} sur ${mistakes.length}.`].filter(Boolean).join(" ");
    if (filtered)
      action = (
        <LinkButton to="entrainement/erreurs" variant="primary" icon={Repeat}>
          Rejouer mes autres erreurs
        </LinkButton>
      );
  }
  return (
    <Page title={REPLAY.title} lead={REPLAY.text} back={{ to: "entrainement", label: "Entraînement" }} actions={settings}>
      <Empty icon={Repeat} title={title} action={action}>
        {text}
      </Empty>
    </Page>
  );
}

/** Une vraie décision ratée, remise en situation sans le verdict, puis reposée jusqu'à ce qu'elle soit acquise. */
export function MistakeDrill({ leakId }: { leakId: string | null }) {
  const { questions, size, ready, mistakes, empty, restart } = useMistakeSeries(leakId);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const round = useRound((next) => {
    setChosen(null);
    setIndex(next);
    if (next === 0) restart();
  }, size || SERIES);

  // Toutes les erreurs d'une fuite partagent rue, situation et défaut : la première suffit à la nommer.
  const leak = leakId ? mistakes[0]?.decision : undefined;
  const settings = leak && (
    <>
      <span className="small soft">{leakTitle(leak)}</span>
      <LinkButton to="entrainement/erreurs" size="sm">
        Rejouer toutes mes erreurs
      </LinkButton>
    </>
  );
  if (ready && questions.length === 0) return <Nothing mistakes={mistakes} empty={empty} filtered={leakId !== null} settings={settings} />;

  const question = questions[index];
  const option = question && chosen !== null ? question.options[chosen] : undefined;
  const choose = (at: number) => {
    if (!question || chosen !== null) return;
    const { review, hand, key } = question;
    const { verdict, best } = gradeAnswer(review, question.options[at]);
    const name = (item: ReviewOption) => optionLabel(item, review.pot);
    const spot = `${cardsLabel(hand.players[hand.hero].cards!)}, ${STREET_LABEL[review.street].toLowerCase()} : le mieux était de ${name(best)}`;
    setChosen(at);
    // Un bon coup compte dans les points du jour, mais n'a pas besoin de revenir.
    answered({ ...(key ? { item: key } : {}), topic: "erreurs", good: verdict !== "faux" });
    round.record({ verdict, recap: key ? `${spot}. En vrai, tu avais choisi de ${name(playedOption(review)!)} (${signedBb(-review.evLoss)}).` : `${spot}, comme tu l'avais fait en vrai.` });
  };

  return (
    <DrillFrame
      drill={{ title: REPLAY.title, text: REPLAY.text, lesson: leak?.kind ? planFor(leak.kind, leak.street, leak.facingBet).lesson : undefined }}
      round={round}
      settings={settings}
      feedback={question && option && <Correction question={question} option={option} />}
    >
      {!question ? (
        <div className="loading" role="status">
          <span className="spinner" aria-hidden /> Préparation de la situation…
        </div>
      ) : (
        <>
          <TableScene
            seats={seatsAt(question.hand, question.frames, question.at, false)}
            board={question.frames[question.at].state.board}
            pot={question.frames[question.at].state.pot}
            caption={`${FORMAT_LABEL[question.hand.format]}, ${shortDate(question.hand.playedAt)}`}
            showBoard={question.review.street !== "preflop"}
          />
          <Story hand={question.hand} review={question.review} />
          <h2 className="drill__prompt">
            {prompt(question.hand, question.review)} <span className="sr-only">Ta main : {cardsLabel(question.hand.players[question.hand.hero].cards!)}.</span>
          </h2>
          <Answers
            inline
            chosen={chosen}
            good={chosen === null ? [] : question.options.flatMap((item, i) => (gradeAnswer(question.review, item).verdict === "juste" ? [i] : []))}
            onChoose={choose}
            options={question.options.map((item) => ({ label: capital(questionLabel(question.review, item)), color: ACTION_COLOR[item.allIn && item.type !== "call" ? "allin" : item.type === "bet" ? "raise" : item.type] }))}
          />
        </>
      )}
    </DrillFrame>
  );
}
