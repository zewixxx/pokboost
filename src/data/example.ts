/** Charge ou retire la session d'exemple. Les mains et leurs verdicts sont déjà calculés : l'ouverture est immédiate. */
import type { DecisionRecord } from "../core/analysis/record";
import type { Hand, TournamentResult } from "../core/hand/types";
import { engine } from "../workers/engine";
import { startAnalysis } from "./analyst";
import { deleteHands } from "./importer";
import { addEntries, library, restoreDecisions } from "./library";
import { createStore } from "./store";

/** Vrai pendant le chargement. */
export const exampleLoading = createStore(false);

const DAY = 86_400_000;

interface ExampleFile {
  hands: Hand[];
  results: TournamentResult[];
  records: DecisionRecord[];
}

export async function loadExample(): Promise<void> {
  if (exampleLoading.get()) return;
  exampleLoading.set(true);
  try {
    const { default: text } = await import("./example-session.json?raw");
    const { hands, results, records } = JSON.parse(text) as ExampleFile;
    // La dernière session date toujours de la veille, aux mêmes heures.
    const shift = (Math.floor(Date.now() / DAY) - 1 - Math.floor(Date.parse(hands[hands.length - 1].playedAt) / DAY)) * DAY;
    const moved = (iso: string) => new Date(Date.parse(iso) + shift).toISOString();
    const recent = hands.map((hand) => ({ ...hand, playedAt: moved(hand.playedAt) }));
    await addEntries(
      await engine.run("describe", { hands: recent }),
      results.map((result) => ({ ...result, startedAt: result.startedAt && moved(result.startedAt) })),
    );
    await restoreDecisions(records.map((record) => ({ ...record, decisions: record.decisions.map((decision) => ({ ...decision, playedAt: moved(decision.playedAt) })) })));
  } finally {
    exampleLoading.set(false);
  }
  void startAnalysis();
}

export const exampleHands = (): string[] => library.get().rows.filter((row) => row.room === "exemple").map((row) => row.id);
export const removeExample = (): Promise<void> => deleteHands(exampleHands());
