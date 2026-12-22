import { useCallback, useEffect, useState } from "react";
import type { DecisionReview, ReviewOption } from "../../core/analysis/types";
import { buildFrames, type Frame } from "../../core/hand/state";
import type { Hand } from "../../core/hand/types";
import { handPercentile } from "../../core/handOrder";
import { clearCut, questionOptions, replayable } from "../../core/training/decision";
import { planSeries, type Mistake, type Spot } from "../../core/training/mistakes";
import { reviewHand } from "../../data/analyst";
import { reportIncident } from "../../data/incidents";
import { handById } from "../../data/library";
import { useMistakes, usePreferredRecords, usePreferredRows } from "../../data/scope";
import { settings } from "../../data/settings";
import { Cancelled, Channel } from "../../workers/engine";
import { useRng } from "./useRound";

export interface Question {
  hand: Hand;
  review: DecisionReview;
  frames: Frame[];
  /** Étape affichée : juste avant ta décision. */
  at: number;
  options: ReviewOption[];
  /** Clé de l'erreur à faire revenir ; absente pour un bon coup glissé dans la série. */
  key?: string;
}

interface Series {
  questions: Question[];
  /** Nombre de questions prévues, puis réel une fois tout préparé. */
  size: number;
  ready: boolean;
  /** Erreurs connues quand la série a été composée. */
  known: number;
}

async function prepare(spot: Spot | Mistake, channel: Channel): Promise<Question | null> {
  const hand = await handById(spot.handId);
  if (!hand) return null;
  // Verdict gardé, ou refait pour la session d'exemple et les sauvegardes, qui n'en ont que le résumé.
  const analysis = await reviewHand(hand, { profile: settings.get().profile, adapt: false }, channel);
  const review = analysis?.decisions[spot.index];
  const key = "key" in spot ? spot.key : undefined;
  if (!review || !(key ? replayable(review) : clearCut(review))) return null;
  const frames = buildFrames(hand);
  const at = frames.findIndex((frame) => frame.kind === "action" && frame.actionIndex === review.actionIndex) - 1;
  return at < 0 ? null : { hand, review, frames, at, options: questionOptions(review), key };
}

/** Compose une série, puis prépare ses questions une à une pendant que tu réponds. */
export function useMistakeSeries(leakId: string | null) {
  const rows = usePreferredRows();
  const records = usePreferredRecords();
  const mistakes = useMistakes(leakId);
  const rng = useRng();
  const [turn, setTurn] = useState(0);
  const [series, setSeries] = useState<Series>({ questions: [], size: 0, ready: false, known: 0 });

  useEffect(() => {
    const channel = new Channel();
    let active = true;
    const classes = new Map(rows.map((row) => [row.id, row.handClass]));
    const strength = (handId: string) => {
      const handClass = classes.get(handId);
      return handClass === undefined || handClass < 0 ? undefined : handPercentile(handClass);
    };
    const plan = planSeries(records, mistakes, { now: Date.now(), rng, strength });
    const known = mistakes.length;
    const show = (questions: Question[], size: number, ready: boolean) => active && setSeries({ questions, size, ready, known });
    show([], plan.order.length, false);

    const next = async (spots: (Spot | Mistake)[]): Promise<Question | null> => {
      while (active && spots.length) {
        const spot = spots.shift()!;
        try {
          const question = await prepare(spot, channel);
          if (question) return question;
        } catch (error) {
          if (error instanceof Cancelled) return null;
          reportIncident("analyse", `Question impossible à préparer (${spot.handId})`, error);
        }
      }
      return null;
    };
    const fill = async () => {
      const questions: Question[] = [];
      for (const good of plan.order) {
        const question = await next(good ? plan.good : plan.mistakes);
        if (question) {
          questions.push(question);
          show([...questions], plan.order.length, false);
        } else if (!good) break; // Plus d'erreur à poser : des bons coups seuls n'auraient pas de sens.
      }
      show(questions, questions.length, true);
    };
    void fill();
    return () => {
      active = false;
      channel.stop();
    };
    // La série est figée à sa composition : les réponses changent `mistakes`, mais pas la série en cours.
  }, [turn, leakId]);

  const restart = useCallback(() => setTurn((value) => value + 1), []);
  // Série vide, mais l'analyse de fond vient de trouver d'autres erreurs : on recompose.
  const stale = series.ready && series.questions.length === 0 && mistakes.length !== series.known;
  useEffect(() => {
    if (stale) restart();
  }, [stale, restart]);

  return { ...series, mistakes, empty: rows.length === 0, restart };
}
