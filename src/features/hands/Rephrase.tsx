import { useEffect, useState } from "react";
import { MessageSquareText } from "lucide-react";
import type { DecisionReview } from "../../core/analysis/types";
import type { Hand } from "../../core/hand/types";
import { assistant, rephrase, watchAssistant } from "../../data/assistant";
import { reportIncident } from "../../data/incidents";
import { useStore } from "../../data/store";
import { Button } from "../../ui/Button";
import { Alert } from "../../ui/Layout";

type State = { kind: "pret" } | { kind: "attente" } | { kind: "texte"; text: string } | { kind: "refus"; text: string };

/** « Explique-moi autrement » : visible seulement si l'assistant local est installé. */
export function Rephrase({ hand, review }: { hand: Hand; review: DecisionReview }) {
  const status = useStore(assistant);
  const [state, setState] = useState<State>({ kind: "pret" });
  useEffect(watchAssistant, []);
  if (!status?.active) return null;

  const ask = async () => {
    setState({ kind: "attente" });
    try {
      const text = await rephrase(hand, review);
      setState(text ? { kind: "texte", text } : { kind: "refus", text: "La réponse s'écartait des chiffres du moteur : elle a été écartée. L'explication ci-dessus reste la bonne." });
    } catch (error) {
      reportIncident("interface", "L'assistant local n'a pas répondu", error);
      setState({ kind: "refus", text: "L'assistant n'a pas répondu. L'incident est noté dans Réglages → Diagnostic." });
    }
  };
  if (state.kind === "texte")
    return (
      <Alert title="Dit autrement" live>
        {state.text}
      </Alert>
    );
  return (
    <>
      {state.kind === "refus" && <Alert tone="warn" title={state.text} live />}
      <div>
        <Button size="sm" icon={MessageSquareText} busy={state.kind === "attente"} onClick={() => void ask()}>
          {state.kind === "attente" ? "L'assistant écrit…" : "Explique-moi autrement"}
        </Button>
      </div>
    </>
  );
}
