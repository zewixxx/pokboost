import { useMemo, useState } from "react";
import { CLASS_NAME } from "../../core/combos";
import { gradePush, pushQuestion, type PushQuestion } from "../../core/training/preflop";
import { answered } from "../../data/personal";
import { Segmented } from "../../ui/Fields";
import { bb, share, signedBb } from "../../ui/format";
import { ACTION_COLOR, RangeGrid, RangeLegend } from "../../ui/poker/RangeGrid";
import { TableScene } from "../../ui/poker/TableScene";
import { Answers, DrillFrame, VerdictBanner } from "./DrillFrame";
import { drillById } from "./drills";
import { pushScene } from "./scene";
import { useRng, useRound } from "./useRound";

type Depth = "court" | "moyen" | "tous";
const DEPTHS: Record<Depth, readonly number[]> = { court: [4, 5, 6, 7, 8], moyen: [9, 10, 12, 14, 16, 18], tous: [5, 6, 8, 10, 12, 15, 18, 20] };
type Mode = "ouvrir" | "payer" | "deux";

const drill = drillById("tapis")!;

export function PushDrill() {
  const [depth, setDepth] = useState<Depth>("tous");
  const [mode, setMode] = useState<Mode>("deux");
  const rng = useRng();
  const make = (nextDepth: Depth, nextMode: Mode): PushQuestion =>
    pushQuestion(rng, { depths: DEPTHS[nextDepth], ante: 0.125, modes: nextMode === "deux" ? ["ouvrir", "payer"] : [nextMode] });
  const [question, setQuestion] = useState(() => make(depth, mode));
  const [chosen, setChosen] = useState<number | null>(null);
  const draw = (nextDepth = depth, nextMode = mode) => {
    setChosen(null);
    setQuestion(make(nextDepth, nextMode));
  };
  const round = useRound(() => draw());
  const scene = useMemo(() => pushScene(question), [question]);
  const layers = useMemo(() => [{ id: "tapis", label: question.mode === "ouvrir" ? "Tapis" : "Payer", color: ACTION_COLOR[question.mode === "ouvrir" ? "allin" : "call"], weights: question.range }], [question]);

  const hand = CLASS_NAME[question.handClass];
  const go = question.mode === "ouvrir" ? "Tapis" : "Payer";
  const indifferent = Math.abs(question.ev) < 0.05;
  const verdict = chosen === null ? null : gradePush(question, chosen === 1);
  const choose = (index: number) => {
    if (chosen !== null) return;
    const result = gradePush(question, index === 1);
    setChosen(index);
    answered({ topic: `tapis-${question.mode}`, good: result !== "faux" });
    round.record({ verdict: result, recap: `${hand}, ${bb(question.depth, 0)}, ${question.hero}${question.villain ? ` face au tapis de ${question.villain}` : ""} : ${question.ev > 0 ? go.toLowerCase() : "passer"} (${signedBb(question.ev, 2)}).` });
  };

  return (
    <DrillFrame
      drill={drill}
      round={round}
      settings={
        <>
          <Segmented
            label="Profondeur"
            value={depth}
            options={[{ value: "court", label: "4 à 8 bb" }, { value: "moyen", label: "9 à 18 bb" }, { value: "tous", label: "Mélangé" }]}
            onChange={(value) => {
              setDepth(value);
              if (!round.answered) draw(value);
            }}
          />
          <Segmented
            label="Situation"
            value={mode}
            options={[{ value: "ouvrir", label: "Pousser" }, { value: "payer", label: "Payer un tapis" }, { value: "deux", label: "Les deux" }]}
            onChange={(value) => {
              setMode(value);
              if (!round.answered) draw(depth, value);
            }}
          />
        </>
      }
      feedback={
        verdict && (
          <>
            <VerdictBanner verdict={verdict} title={indifferent ? "Les deux se valent" : undefined}>
              {indifferent
                ? `À l'équilibre, ${hand} rapporte à peu près autant dans les deux cas (${signedBb(question.ev, 2)}).`
                : `${go} avec ${hand} ${question.ev > 0 ? "rapporte" : "coûte"} ${bb(Math.abs(question.ev), 2)} par rapport à passer.`}
            </VerdictBanner>
            <p className="small soft">
              À l'équilibre, on {question.mode === "ouvrir" ? "pousse" : "paie"} ici {share(question.fraction)} des mains.
            </p>
            <RangeGrid label={`Range d'équilibre, ${go.toLowerCase()}`} layers={layers} marked={question.handClass} />
            <RangeLegend layers={layers} />
            <p className="small muted">Calculé pour gagner des jetons. Près des prix, l'ICM demande d'être plus prudent.</p>
          </>
        )
      }
    >
      <TableScene seats={scene.seats} board={[]} pot={scene.pot} caption={scene.caption} showBoard={false} />
      <h2 className="drill__prompt">{question.mode === "ouvrir" ? "Personne n'est entré. Tapis ou passe ?" : "Un joueur est à tapis devant toi. Tu paies ?"}</h2>
      <Answers
        inline
        chosen={chosen}
        good={indifferent ? [0, 1] : [question.ev > 0 ? 1 : 0]}
        onChoose={choose}
        options={[{ label: "Passer", color: ACTION_COLOR.fold }, { label: go, color: ACTION_COLOR[question.mode === "ouvrir" ? "allin" : "call"] }]}
      />
    </DrillFrame>
  );
}
