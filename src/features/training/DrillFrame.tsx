import { useEffect, useRef, type ReactNode } from "react";
import { ArrowRight, Check, Minus, RotateCcw, X } from "lucide-react";
import { Page } from "../../app/Page";
import { href } from "../../app/router";
import type { Verdict } from "../../core/training/preflop";
import { Button, LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { Alert, Card, Ring } from "../../ui/Layout";
import { calm, useHeat } from "../../ui/motion";
import { play } from "../../ui/sound";
import { useKeys } from "../../ui/useKeys";
import type { DrillInfo } from "./drills";
import type { Round, RoundAnswer } from "./useRound";

const MARK = { juste: Check, accepte: Minus, faux: X } as const;
const MARK_LABEL = { juste: "Juste", accepte: "Accepté", faux: "Erreur" } as const;

function Dots({ round }: { round: Round }) {
  return (
    <ol className="dots" aria-label={`Question ${Math.min(round.size, round.answers.length + (round.answered ? 0 : 1))} sur ${round.size}`}>
      {Array.from({ length: round.size }, (_, i) => {
        const answer = round.answers[i];
        const Icon = answer && MARK[answer.verdict];
        return (
          <li key={i} className={cx("dots__item", answer && `dots__item--${answer.verdict}`)} aria-label={answer ? MARK_LABEL[answer.verdict] : undefined}>
            {Icon && <Icon size={12} strokeWidth={3} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

function Summary({ drill, round }: { drill: Pick<DrillInfo, "title" | "lesson">; round: Round }) {
  const good = round.answers.filter((answer) => answer.verdict !== "faux").length;
  const missed = round.answers.filter((answer) => answer.verdict === "faux");
  const ratio = good / round.size;
  useKeys({ Enter: round.restart, " ": round.restart });
  return (
    <div className="stack">
      <Card>
        <div className="row" style={{ "--gap": "var(--s6)" } as React.CSSProperties}>
          <Ring value={good} max={round.size} size={112} label={`${good} bonnes réponses sur ${round.size}`}>
            {good}/{round.size}
          </Ring>
          <div className="stack grow" style={{ "--gap": "var(--s3)", minWidth: 220 } as React.CSSProperties}>
            <h2 className="card__title">{ratio === 1 ? "Sans faute." : ratio >= 0.8 ? "Très bonne série." : ratio >= 0.5 ? "C'est en train de rentrer." : "Ce thème mérite une relecture."}</h2>
            <p className="soft">
              {missed.length === 0 ? "Monte le niveau ou change d'exercice : c'est la difficulté qui fait progresser." : "Les questions ratées reviendront dans les prochaines séries."}
            </p>
            <div className="row">
              <Button variant="primary" icon={RotateCcw} onClick={round.restart}>
                Encore {round.size}
              </Button>
              {drill.lesson && ratio < 0.8 && <LinkButton to={`cours/${drill.lesson.id}`}>Relire la leçon</LinkButton>}
              <LinkButton to="entrainement" variant="ghost">
                Autres exercices
              </LinkButton>
            </div>
          </div>
        </div>
      </Card>
      {missed.length > 0 && (
        <Card title="À revoir">
          <ul className="lesson__list">
            {missed.map((answer, i) => (
              <li key={i}>{answer.recap}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/** Réponses sans erreur, à la suite, jusqu'à la dernière donnée. */
function streakOf(answers: readonly RoundAnswer[]): number {
  let count = 0;
  while (count < answers.length && answers[answers.length - 1 - count].verdict !== "faux") count++;
  return count;
}

interface DrillFrameProps {
  drill: Pick<DrillInfo, "title" | "text" | "lesson">;
  round: Round;
  /** Réglages de l'exercice, au-dessus de la question. */
  settings?: ReactNode;
  /** Correction, affichée une fois la réponse donnée. */
  feedback: ReactNode | null;
  children: ReactNode;
}

/** Cadre de tous les exercices : réglages, progression, question, correction, bilan. */
export function DrillFrame({ drill, round, settings, feedback, children }: DrillFrameProps) {
  useKeys({ Enter: round.next, " ": round.next }, round.answered && !round.finished);
  const panel = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLDivElement>(null);
  // Chaque bonne réponse d'affilée réchauffe la pièce ; une erreur la refroidit.
  const streak = streakOf(round.answers);
  useHeat(0.14 + Math.min(1, streak / 8) * 0.8);
  useEffect(() => {
    if (round.answers.length > 0) play(streak > 0 ? "right" : "wrong");
  }, [round.answers.length]);
  useEffect(() => {
    // Sur mobile la correction s'affiche sous la question : on l'amène à l'écran,
    // puis on remonte en haut de la question suivante pour voir la table, la question et les réponses d'un coup.
    if (window.innerWidth >= 1080) return;
    const options: ScrollIntoViewOptions = { block: "start", behavior: calm() ? "auto" : "smooth" };
    if (round.answered) panel.current?.scrollIntoView?.(options);
    else if (round.answers.length > 0) question.current?.scrollIntoView?.(options);
  }, [round.answered, round.answers.length]);
  return (
    <Page title={drill.title} back={{ to: "entrainement", label: "Entraînement" }} actions={!round.finished && settings}>
      {round.finished ? (
        <Summary drill={drill} round={round} />
      ) : (
        <>
          <Dots round={round} />
          <div className="split split--table" style={{ "--main": "1.6fr" } as React.CSSProperties}>
            <div className="drill__question" ref={question}>
              <Card>{children}</Card>
            </div>
            {feedback ? (
              <div className="feedback" ref={panel}>
                <Card>
                  {feedback}
                  <Button variant="primary" size="lg" iconEnd={ArrowRight} block onClick={round.next}>
                    {round.answers.length >= round.size ? "Voir le bilan" : "Question suivante"}
                  </Button>
                </Card>
              </div>
            ) : (
              <div className="drill__aside small">
                <p className="soft">{drill.text}</p>
                {drill.lesson && (
                  <p className="muted">
                    Besoin d'un rappel ?{" "}
                    <a className="link" href={href(`cours/${drill.lesson.id}`)}>
                      {drill.lesson.label}
                    </a>
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Page>
  );
}

const VERDICT_TONE = { juste: "pos", accepte: "info", faux: "neg" } as const;

export function VerdictBanner({ verdict, title, children }: { verdict: Verdict; title?: string; children?: ReactNode }) {
  return (
    <Alert tone={VERDICT_TONE[verdict]} title={title ?? { juste: "Juste", accepte: "Accepté", faux: "Ce n'est pas ça" }[verdict]} live>
      {children}
    </Alert>
  );
}

export interface AnswerOption {
  label: ReactNode;
  /** Pastille de couleur, la même que dans les tableaux. */
  color?: string;
}

interface AnswersProps {
  options: readonly AnswerOption[];
  chosen: number | null;
  /** Bonnes réponses, connues une fois la réponse donnée. */
  good: readonly number[];
  onChoose: (index: number) => void;
  /** Boutons courts, côte à côte. */
  inline?: boolean;
}

/** Boutons de réponse. Les touches 1, 2, 3… répondent aussi. */
export function Answers({ options, chosen, good, onChoose, inline }: AnswersProps) {
  useKeys(Object.fromEntries(options.map((_, i) => [String(i + 1), () => onChoose(i)])), chosen === null);
  return (
    <div className={cx("answers", inline && "answers--inline")} role="group" aria-label="Réponses">
      {options.map((option, i) => {
        const right = chosen !== null && good.includes(i);
        const wrong = chosen === i && !right;
        return (
          <button key={i} type="button" className={cx("answer", right && "answer--good", wrong && "answer--bad")} aria-pressed={chosen === i} disabled={chosen !== null} onClick={() => onChoose(i)}>
            {option.color && <span className="legend__key" style={{ background: option.color }} aria-hidden />}
            <span className="grow">{option.label}</span>
            {right ? <Check size={17} aria-label="Bonne réponse" /> : wrong ? <X size={17} aria-label="Ta réponse, fausse" /> : <kbd aria-hidden>{i + 1}</kbd>}
          </button>
        );
      })}
    </div>
  );
}
