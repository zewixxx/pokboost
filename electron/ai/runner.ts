/** Charge un modèle avec node-llama-cpp. Il ne calcule rien : le moteur fournit les faits, il les reformule. */
import type { Runner } from "./assistant";

const ROLE =
  "Tu es un coach de poker qui parle français et tutoie le joueur. Tu expliques le verdict qu'on te donne, en trois phrases simples. " +
  "Tu reprends les chiffres et les cartes tels quels, et tu n'en ajoutes aucun.";

/** Sans carte graphique : plus lent, mais identique d'un ordinateur à l'autre. Et jamais de compilation sur place. */
const PROCESSOR = { gpu: false, build: "never", skipDownload: true } as const;

/** Raison pour laquelle l'assistant ne peut pas fonctionner ici, ou `null`. */
export async function checkRunner(): Promise<string | null> {
  try {
    const { getLlama } = await import("node-llama-cpp");
    await getLlama({ ...PROCESSOR, dryRun: true });
    return null;
  } catch {
    return "Le composant de calcul de l'assistant ne démarre pas ici. Tout le reste de l'application fonctionne normalement.";
  }
}

export async function loadRunner(file: string, threads: number): Promise<Runner> {
  const { getLlama, LlamaChatSession, LlamaLogLevel } = await import("node-llama-cpp");
  const llama = await getLlama({ ...PROCESSOR, logLevel: LlamaLogLevel.error });
  const model = await llama.loadModel({ modelPath: file });
  const context = await model.createContext({ contextSize: 2048, threads });
  return {
    async ask(prompt) {
      // Une conversation neuve à chaque question : la réponse ne dépend que des faits donnés.
      const contextSequence = context.getSequence();
      try {
        return await new LlamaChatSession({ contextSequence, systemPrompt: ROLE }).prompt(prompt, { maxTokens: 260, temperature: 0.2 });
      } finally {
        contextSequence.dispose();
      }
    },
    dispose: () => llama.dispose(),
  };
}
