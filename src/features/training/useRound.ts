import { useCallback, useState } from "react";
import { createRng, randomSeed, type Rng } from "../../core/rng";
import type { Verdict } from "../../core/training/preflop";

export interface RoundAnswer {
  verdict: Verdict;
  /** Rappel de la question et de la bonne réponse, pour le bilan. */
  recap: string;
}

export interface Round {
  size: number;
  answers: readonly RoundAnswer[];
  /** La question affichée a reçu sa réponse. */
  answered: boolean;
  finished: boolean;
  record: (answer: RoundAnswer) => void;
  next: () => void;
  restart: () => void;
}

/** Un tirage propre à l'exercice ouvert. */
export function useRng(): Rng {
  const [rng] = useState(() => createRng(randomSeed()));
  return rng;
}

/** Une série de questions. `onNext` affiche la question suivante (son rang est donné). */
export function useRound(onNext: (index: number) => void, size = 10): Round {
  const [answers, setAnswers] = useState<RoundAnswer[]>([]);
  const [shown, setShown] = useState(0);
  const answered = answers.length > shown;

  const record = useCallback((answer: RoundAnswer) => setAnswers((list) => [...list, answer]), []);
  const next = () => {
    if (!answered) return;
    setShown(shown + 1);
    if (shown + 1 < size) onNext(shown + 1);
  };
  const restart = () => {
    setAnswers([]);
    setShown(0);
    onNext(0);
  };
  return { size, answers, answered, finished: shown >= size, record, next, restart };
}
