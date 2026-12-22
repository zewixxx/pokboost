import { useState } from "react";
import { mathQuestion, type ChoiceQuestion } from "../../core/training/maths";
import { answered } from "../../data/personal";
import { CardRow } from "../../ui/poker/Cards";
import { Answers, DrillFrame, VerdictBanner } from "./DrillFrame";
import type { DrillInfo } from "./drills";
import { useRng, useRound } from "./useRound";

/** Exercices à choix : cotes, outs, défense, bluff, combinaisons, lecture du board. */
export function MathDrill({ drill }: { drill: DrillInfo }) {
  const rng = useRng();
  const [question, setQuestion] = useState<ChoiceQuestion>(() => mathQuestion(rng, drill.questions!));
  const [chosen, setChosen] = useState<number | null>(null);
  const round = useRound(() => {
    setChosen(null);
    setQuestion(mathQuestion(rng, drill.questions!));
  });

  const choose = (index: number) => {
    if (chosen !== null) return;
    const good = index === question.answer;
    setChosen(index);
    answered({ topic: question.topic, good });
    round.record({ verdict: good ? "juste" : "faux", recap: `${question.prompt} ${question.explanation}` });
  };
  const withCards = question.choices.some((choice) => choice.cards);
  return (
    <DrillFrame
      drill={drill}
      round={round}
      feedback={
        chosen !== null && (
          <VerdictBanner verdict={chosen === question.answer ? "juste" : "faux"}>{question.explanation}</VerdictBanner>
        )
      }
    >
      {(question.hand || question.board) && (
        <div className="showcase">
          {question.hand && (
            <div>
              <span className="small muted">Ta main</span>
              <CardRow cards={question.hand} size="lg" label="Ta main" />
            </div>
          )}
          {question.board && (
            <div>
              <span className="small muted">{question.topic === "combos" ? "Cartes visibles" : "Board"}</span>
              <CardRow cards={question.board} size="lg" label="Cartes communes" />
            </div>
          )}
        </div>
      )}
      <h2 className="drill__prompt">{question.prompt}</h2>
      <Answers
        inline={withCards || question.choices.every((choice) => choice.label.length < 12)}
        chosen={chosen}
        good={chosen === null ? [] : [question.answer]}
        onChoose={choose}
        options={question.choices.map((choice) => ({
          label: (
            <span className="row">
              {choice.label}
              {choice.cards && <CardRow cards={choice.cards} size="sm" label={choice.label || "Main"} />}
            </span>
          ),
        }))}
      />
    </DrillFrame>
  );
}
