/** Assistant local : état, téléchargements demandés par l'utilisateur, et questions posées une par une au modèle. */
import type { AiStatus } from "../bridge";
import { downloadModel, isInstalled, modelFile, MODELS, recommended, removeModel, type Model } from "./models";

/** Modèle chargé en mémoire. */
export interface Runner {
  ask(prompt: string): Promise<string>;
  dispose(): Promise<void>;
}

export interface AssistantOptions {
  folder: string;
  memoryGb: number;
  request: typeof fetch;
  /** Rend la raison pour laquelle l'assistant ne peut pas fonctionner ici, ou `null`. */
  check(): Promise<string | null>;
  load(file: string): Promise<Runner>;
  changed(status: AiStatus): void;
}

/** Un modèle occupe beaucoup de mémoire : on la rend après quelques minutes sans question. */
const IDLE = 5 * 60_000;

export class Assistant {
  private downloading: { model: Model; percent: number; stop: AbortController } | null = null;
  private loaded: { id: string; runner: Promise<Runner> } | null = null;
  private last: Promise<unknown> = Promise.resolve();
  private idle: NodeJS.Timeout | undefined;
  private problem: string | null = null;
  private checked: Promise<void> | undefined;

  constructor(private readonly options: AssistantOptions) {}

  /** Vérifie une seule fois que le composant de calcul démarre. */
  ready(): Promise<void> {
    return (this.checked ??= this.options.check().then((problem) => void (this.problem = problem)));
  }

  /** Le modèle conseillé s'il est là, sinon le plus gros déjà téléchargé. */
  private active(): Model | null {
    const { folder, memoryGb } = this.options;
    const best = recommended(memoryGb);
    return isInstalled(folder, best) ? best : (MODELS.findLast((model) => isInstalled(folder, model)) ?? null);
  }

  status(): AiStatus {
    const { folder, memoryGb } = this.options;
    const best = recommended(memoryGb);
    return {
      available: this.problem === null,
      ...(this.problem && { reason: this.problem }),
      models: MODELS.map((model) => ({
        id: model.id,
        label: model.label,
        description: model.description,
        sizeGb: model.sizeMb / 1024,
        recommended: model === best,
        installed: isInstalled(folder, model),
      })),
      active: this.active()?.id ?? null,
      downloading: this.downloading && { id: this.downloading.model.id, percent: this.downloading.percent },
    };
  }

  private changed(): void {
    this.options.changed(this.status());
  }

  /** Se termine avec le téléchargement. Un arrêt demandé par l'utilisateur n'est pas une erreur. */
  async download(id: string): Promise<void> {
    if (this.downloading) throw new Error("Un téléchargement est déjà en cours");
    const { folder, request } = this.options;
    const model = known(id);
    const current = { model, percent: 0, stop: new AbortController() };
    this.downloading = current;
    this.changed();
    let shown = 0;
    try {
      await downloadModel(folder, model, request, current.stop.signal, (percent) => {
        current.percent = percent;
        if (Date.now() - shown < 400) return;
        shown = Date.now();
        this.changed();
      });
    } catch (error) {
      if (!current.stop.signal.aborted) throw error;
      await removeModel(folder, model);
    } finally {
      this.downloading = null;
      this.changed();
    }
  }

  cancelDownload(): void {
    this.downloading?.stop.abort();
  }

  async remove(id: string): Promise<void> {
    const model = known(id);
    if (this.loaded?.id === id) await this.release();
    await removeModel(this.options.folder, model);
    this.changed();
  }

  /** Une question à la fois : chacune attend la fin de la précédente. */
  ask(prompt: string): Promise<string> {
    const answer = this.last.then(() => this.answer(prompt));
    this.last = answer.catch(() => undefined);
    return answer;
  }

  private async answer(prompt: string): Promise<string> {
    const model = this.active();
    if (!model) throw new Error("Aucun modèle installé");
    clearTimeout(this.idle);
    if (this.loaded?.id !== model.id) {
      await this.release();
      this.loaded = { id: model.id, runner: this.options.load(modelFile(this.options.folder, model)) };
    }
    try {
      return await (await this.loaded!.runner).ask(prompt);
    } catch (error) {
      await this.release();
      throw error;
    } finally {
      this.idle = setTimeout(() => void this.release(), IDLE);
      this.idle.unref();
    }
  }

  private async release(): Promise<void> {
    clearTimeout(this.idle);
    const loaded = this.loaded;
    this.loaded = null;
    await loaded?.runner.then((runner) => runner.dispose()).catch(() => undefined);
  }
}

function known(id: string): Model {
  const model = MODELS.find((candidate) => candidate.id === id);
  if (!model) throw new Error("Modèle inconnu");
  return model;
}
