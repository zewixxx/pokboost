/** Modèles de langage proposés : licence libre (Apache 2.0), format GGUF, calcul sur le processeur. */
import { createWriteStream, existsSync, statSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";

export interface Model {
  id: string;
  label: string;
  description: string;
  url: string;
  sizeMb: number;
  /** Mémoire vive conseillée. */
  memoryGb: number;
}

const HUB = "https://huggingface.co";

/** Du plus léger au plus lourd. */
export const MODELS: readonly Model[] = [
  {
    id: "qwen2.5-0.5b",
    label: "Très léger",
    description: "Qwen 2.5, 0,5 milliard de paramètres. Réponse en une ou deux secondes, formulations parfois maladroites.",
    url: `${HUB}/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf`,
    sizeMb: 469,
    memoryGb: 0,
  },
  {
    id: "qwen2.5-1.5b",
    label: "Léger",
    description: "Qwen 2.5, 1,5 milliard de paramètres. Bon équilibre entre vitesse et qualité.",
    url: `${HUB}/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf`,
    sizeMb: 1066,
    memoryGb: 6,
  },
  {
    id: "qwen2.5-7b",
    label: "Puissant",
    description: "Qwen 2.5, 7 milliards de paramètres. Le plus naturel, mais il faut patienter une vingtaine de secondes par réponse.",
    url: `${HUB}/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf`,
    sizeMb: 4466,
    memoryGb: 18,
  },
];

/** Le plus gros modèle qui tient à l'aise dans la mémoire de l'ordinateur. */
export const recommended = (memoryGb: number): Model => MODELS.findLast((model) => memoryGb >= model.memoryGb) ?? MODELS[0];

export const modelFile = (folder: string, model: Model): string => path.join(folder, path.basename(new URL(model.url).pathname));

const sizeOf = (file: string) => (existsSync(file) ? statSync(file).size : 0);
const complete = (size: number, model: Model) => size >= model.sizeMb * 1024 * 1024 * 0.95;

export const isInstalled = (folder: string, model: Model): boolean => complete(sizeOf(modelFile(folder, model)), model);

/** Télécharge un modèle. Une coupure garde la partie déjà reçue : la fois suivante, il reprend où il en était. */
export async function downloadModel(folder: string, model: Model, request: typeof fetch, signal: AbortSignal, onProgress: (percent: number) => void): Promise<void> {
  await mkdir(folder, { recursive: true });
  const file = modelFile(folder, model);
  const part = `${file}.part`;
  const kept = sizeOf(part);
  const response = await request(model.url, { signal, headers: kept ? { range: `bytes=${kept}-` } : {} });
  if (!response.ok || !response.body) throw new Error(`Téléchargement refusé : ${response.status}`);

  const resumed = response.status === 206;
  let received = resumed ? kept : 0;
  const total = received + (Number(response.headers.get("content-length")) || model.sizeMb * 1024 * 1024);
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      onProgress(Math.min(100, (received / total) * 100));
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body as ReadableStream), meter, createWriteStream(part, { flags: resumed ? "a" : "w" }), { signal });
  if (!complete(received, model)) {
    await rm(part, { force: true });
    throw new Error("Fichier reçu incomplet");
  }
  await rename(part, file);
}

export async function removeModel(folder: string, model: Model): Promise<void> {
  for (const file of [modelFile(folder, model), `${modelFile(folder, model)}.part`]) await rm(file, { force: true });
}
