/** État de l'assistant local (modèle de langage sur l'ordinateur). Uniquement dans la version Windows. */
import type { DecisionReview } from "../core/analysis/types";
import { factsOf, isFaithful, promptFor } from "../core/coach/rewrite";
import type { Hand } from "../core/hand/types";
import { desktop, type AiStatus } from "./desktop";
import { reportIncident } from "./incidents";
import { createStore } from "./store";

export const assistant = createStore<AiStatus | null>(null);

let watching = false;

/** Lit l'état une première fois, puis suit les téléchargements. */
export function watchAssistant(): void {
  const bridge = desktop();
  if (!bridge || watching) return;
  watching = true;
  bridge.ai.onProgress((status) => assistant.set(status));
  bridge.ai.status().then(
    (status) => assistant.set(status),
    (error: unknown) => reportIncident("interface", "Assistant local indisponible", error),
  );
}

/** Reformule un verdict. Rend `null` quand la réponse s'écarte des faits, deux fois de suite. */
export async function rephrase(hand: Hand, review: DecisionReview): Promise<string | null> {
  const bridge = desktop();
  if (!bridge) return null;
  const facts = factsOf(hand, review);
  for (let attempt = 0; attempt < 2; attempt++) {
    const answer = await bridge.ai.ask(promptFor(facts));
    if (isFaithful(answer, facts)) return answer.trim();
  }
  return null;
}
