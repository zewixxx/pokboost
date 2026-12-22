import { useState } from "react";
import { equityQuestion, estimateScore, type EstimateQuestion } from "../../core/training/maths";
import { cardsLabel } from "../../core/cards";
import { answered } from "../../data/personal";
import { Button } from "../../ui/Button";
import { Slider } from "../../ui/Fields";
import { fmt, pct } from "../../ui/format";
import { CardRow } from "../../ui/poker/Cards";
import { useKeys } from "../../ui/useKeys";
import { DrillFrame, VerdictBanner } from "./DrillFrame";
import { drillById } from "./drills";
import { useRng, useRound } from "./useRound";

const drill = drillById("equite")!;
const verdictOf = (gap: number) => (gap <= 5 ? "juste" : gap <= 10 ? "accepte" : "faux");

export function EquityDrill() {
  const rng = useRng();
  const [question, setQuestion] = useState<EstimateQuestion>(() => equityQuestion(rng));
  const [guess, setGuess] = useState(50);
  const round = useRound(() => {
    setGuess(50);
    setQuestion(equityQuestion(rng));
  });
  const submit = () => {
    if (round.answered) return;
    const gap = Math.abs(guess - question.answer);
    answered({ topic: "equite", good: gap <= 10 });
    round.record({ verdict: verdictOf(gap), recap: `${cardsLabel(question.hand)} contre ${question.against.cards ? cardsLabel(question.against.cards) : question.against.label}${question.board.length ? ` sur ${cardsLabel(question.board)}` : ""} : ${pct(question.answer, 1)}.` });
  };
  useKeys(
    {
      Enter: submit,
      ArrowLeft: () => setGuess((value) => Math.max(0, value - 1)),
      ArrowRight: () => setGuess((value) => Math.min(100, value + 1)),
    },
    !round.answered && !round.finished,
  );
  const gap = Math.abs(guess - question.answer);
  return (
    <DrillFrame
      drill={drill}
      round={round}
      feedback={
        round.answered && (
          <>
            <VerdictBanner verdict={verdictOf(gap)} title={`${estimateScore(question.answer, guess)} points sur 100`}>
              {question.explanation} Tu t'es trompé de {fmt(gap)} points.
            </VerdictBanner>
            <p className="small muted">À 5 points près, c'est largement assez précis pour décider à la table.</p>
          </>
        )
      }
    >
      <div className="showcase">
        <div>
          <span className="small muted">Toi</span>
          <CardRow cards={question.hand} size="lg" label="Ta main" />
        </div>
        <div>
          <span className="small muted">Contre</span>
          {question.against.cards ? <CardRow cards={question.against.cards} size="lg" label="Main adverse" /> : <strong>{question.against.label}</strong>}
        </div>
        {question.board.length > 0 && (
          <div>
            <span className="small muted">Board</span>
            <CardRow cards={question.board} size="lg" label="Board" />
          </div>
        )}
      </div>
      <h2 className="drill__prompt">{question.prompt}</h2>
      <div className="guess">
        <output className="guess__value num">{guess} %</output>
        <Slider label="Ton estimation" value={guess} min={0} max={100} onChange={(value) => !round.answered && setGuess(value)} text={`${guess} %`} />
        {round.answered && (
          <div className="guess__scale" aria-hidden>
            <span className="guess__mark" style={{ left: `${question.answer}%` }}>
              {pct(question.answer)}
            </span>
          </div>
        )}
      </div>
      {!round.answered && (
        <Button variant="primary" size="lg" onClick={submit}>
          Valider
        </Button>
      )}
    </DrillFrame>
  );
}
