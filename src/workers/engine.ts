/** Accès aux calculs lourds : un worker par canal, ou le même fil quand les workers n'existent pas (tests). */
import type { TaskInput, TaskName, TaskOutput, TaskProgress } from "./tasks";

export class Cancelled extends Error {
  constructor() {
    super("Calcul annulé");
    this.name = "Cancelled";
  }
}

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
  progress?(value: unknown): void;
}

export const workersAvailable = (): boolean => typeof Worker !== "undefined";

export class Channel {
  private worker: Worker | null = null;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; result?: unknown; progress?: unknown; error?: string }>) => {
      const request = this.pending.get(data.id);
      if (!request) return;
      if ("progress" in data) return request.progress?.(data.progress);
      this.pending.delete(data.id);
      if (data.error !== undefined) request.reject(new Error(data.error));
      else request.resolve(data.result);
    };
    worker.onerror = (event) => this.stop(new Error(event.message || "Le calcul s'est interrompu"));
    this.worker = worker;
    return worker;
  }

  async run<K extends TaskName>(name: K, payload: TaskInput<K>, onProgress?: (value: TaskProgress<K>) => void): Promise<TaskOutput<K>> {
    if (!workersAvailable()) {
      const { tasks } = await import("./tasks");
      const task = tasks[name] as (payload: TaskInput<K>, progress?: (value: TaskProgress<K>) => void) => TaskOutput<K>;
      return task(payload, onProgress);
    }
    const worker = this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, progress: onProgress as (value: unknown) => void });
      worker.postMessage({ id, name, payload });
    });
  }

  /** Arrête net le calcul en cours ; le canal redémarre au prochain appel. */
  stop(reason: Error = new Cancelled()): void {
    this.worker?.terminate();
    this.worker = null;
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const request of waiting) request.reject(reason);
  }
}

/** Calculs courts demandés par l'interface. */
export const engine = new Channel();
/** Le solveur garde sa solution en mémoire entre deux consultations : il a son propre canal. */
export const solverChannel = new Channel();
/** Lecture des fichiers importés. */
export const importChannel = new Channel();
