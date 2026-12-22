import { useEffect, useRef, useState } from "react";
import { cardsLabel } from "../../core/cards";
import { gradeRiver, type RiverQuestion } from "../../core/training/river";
import { randomSeed } from "../../core/rng";
import { answered } from "../../data/personal";
import { Cancelled, Channel } from "../../workers/engine";
import { Button } from "../../ui/Button";
import { bb, pct, share, signedBb } from "../../ui/format";
import { Alert } from "../../ui/Layout";
import { CardRow } from "../../ui/poker/Cards";
import { actionColors, solverActionLabel, solverActionTold } from "../../ui/poker/labels";
import { ShareBar } from "../../ui/poker/RangeGrid";
import { Answers, DrillFrame, VerdictBanner } from "./DrillFrame";
import { drillById } from "./drills";
import { useRound } from "./useRound";

const drill = drillById("river")!;

/** Garde une question d'avance : le solveur travaille pendant que tu réfléchis. */
function useRiverQuestions() {
  const channel = useRef<Channel | null>(null);
  const ahead = useRef<Promise<RiverQuestion> | null>(null);
  const prepare = () => {
    channel.current ??= new Channel();
    const next = channel.current.run("river", { seed: randomSeed() });
    // L'erreur est traitée au moment où la question est demandée.
    next.catch(() => undefined);
    return next;
  };
  useEffect(
    () => () => {
      channel.current?.stop();
      channel.current = null;
      ahead.current = null;
    },
    [],
  );
  return async () => {
    const question = await (ahead.current ?? prepare());
    ahead.current = prepare();
    return question;
  };
}

export function RiverDrill() {
  const [question, setQuestion] = useState<RiverQuestion | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const ask = useRiverQuestions();
  const draw = () => {
    setChosen(null);
    setQuestion(null);
    setFailed(false);
    ask().then(setQuestion, (error: unknown) => {
      if (!(error instanceof Cancelled)) setFailed(true);
    });
  };
  const round = useRound(draw, 8);
  // Première question : une seule fois, à l'ouverture.
  useEffect(draw, []);

  const grade = question && chosen !== null ? gradeRiver(question, chosen) : null;
  const choose = (index: number) => {
    if (!question || chosen !== null) return;
    const result = gradeRiver(question, index);
    setChosen(index);
    answered({ topic: "river", good: result.verdict !== "faux" });
    round.record({ verdict: result.verdict, recap: `${cardsLabel(question.hand)} sur ${cardsLabel(question.board)} : ${solverActionLabel(question.options[result.best].action).toLowerCase()} était le meilleur choix.` });
  };
  // « Le bouton », « La grosse blinde » : l'adversaire est le sujet des phrases.
  const name = question ? question.spot.names[1 - question.hero].toLowerCase() : "";
  const villain = `${name.endsWith("blinde") ? "La" : "Le"} ${name}`;
  const colors = question ? actionColors(question.options.map((option) => option.action)) : [];

  return (
    <DrillFrame
      drill={drill}
      round={round}
      feedback={
        question &&
        grade && (
          <>
            <VerdictBanner verdict={grade.verdict}>
              {grade.loss < 0.01 ? "Aucune option ne rapporte davantage." : `Cette option rapporte ${bb(grade.loss, 2)} de moins que ${solverActionLabel(question.options[grade.best].action).toLowerCase()}, soit ${share(grade.loss / question.report.pot, 1)} du pot.`}
            </VerdictBanner>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Option</th>
                  <th scope="col" className="r">
                    EV
                  </th>
                  <th scope="col" className="r">
                    Fréquence
                  </th>
                </tr>
              </thead>
              <tbody>
                {question.options.map((option, i) => (
                  <tr key={i}>
                    <td className={i === grade.best ? "strong" : undefined}>{solverActionLabel(option.action)}</td>
                    <td className="r">{signedBb(option.ev, 2)}</td>
                    <td className="r">{share(option.frequency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="stack" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
              <span className="small soft">Avec toute sa range, le solveur joue ici :</span>
              <ShareBar items={question.report.actions.map((action, i) => ({ id: String(i), label: solverActionLabel(action, false), color: colors[i], part: action.frequency }))} />
            </div>
            <p className="small muted">Équité de ta main contre la range adverse : {pct(question.equity * 100)}.</p>
          </>
        )
      }
    >
      {failed ? (
        <Alert tone="warn" title="Aucune situation n'a pu être préparée." action={<Button size="sm" onClick={draw}>Réessayer</Button>} />
      ) : !question ? (
        <div className="loading" role="status">
          <span className="spinner" aria-hidden />
          Le solveur prépare la situation…
        </div>
      ) : (
        <>
          <div>
            <h2 className="card__title">{question.spot.title}</h2>
            <p className="small soft">{question.spot.summary}</p>
          </div>
          <div className="showcase">
            <div>
              <span className="small muted">Toi ({question.spot.names[question.hero].toLowerCase()})</span>
              <CardRow cards={question.hand} size="lg" label="Ta main" />
            </div>
            <div>
              <span className="small muted">Board</span>
              <CardRow cards={question.board} size="lg" label="Board" />
            </div>
          </div>
          <p>
            Pot de <strong className="num">{bb(question.pot)}</strong>, il reste <strong className="num">{bb(question.spot.stack)}</strong> à chacun en début de river.{" "}
            {question.history.length === 0
              ? "Tu parles en premier."
              : `${question.history.map((step) => (step.player === question.hero ? `Tu ${solverActionTold(step.action, "tu")}` : `${villain} ${solverActionTold(step.action, "il")}`)).join(". ")}.`}
            {question.toCall > 0 && (
              <>
                {" "}
                Il faut <strong className="num">{bb(question.toCall)}</strong> pour suivre.
              </>
            )}
          </p>
          <h2 className="drill__prompt">Que fais-tu ?</h2>
          <Answers
            chosen={chosen}
            good={grade ? question.options.flatMap((_, i) => (gradeRiver(question, i).verdict === "juste" ? [i] : [])) : []}
            onChoose={choose}
            options={question.options.map((option, i) => ({ label: solverActionLabel(option.action), color: colors[i] }))}
          />
        </>
      )}
    </DrillFrame>
  );
}
