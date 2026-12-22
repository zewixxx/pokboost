// @vitest-environment node
import { existsSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Assistant, type AssistantOptions } from "../ai/assistant";
import { modelFile, MODELS, recommended, type Model } from "../ai/models";
import type { AiStatus } from "../bridge";

let folder: string;
beforeEach(() => (folder = mkdtempSync(path.join(tmpdir(), "pokboost-ia-"))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Fichier de la bonne taille, sans écrire son contenu. */
function install(model: Model): void {
  writeFileSync(modelFile(folder, model), "");
  truncateSync(modelFile(folder, model), model.sizeMb * 1024 * 1024);
}

function setUp(changes: Partial<AssistantOptions> = {}) {
  const seen: AiStatus[] = [];
  const runner = { ask: vi.fn(async (prompt: string) => `réponse à ${prompt}`), dispose: vi.fn(async () => undefined) };
  const options = { folder, memoryGb: 8, request: vi.fn<typeof fetch>(), check: async () => null, load: vi.fn(async () => runner), changed: (status: AiStatus) => void seen.push(status), ...changes };
  return { assistant: new Assistant(options), options, runner, seen };
}

describe("assistant local", () => {
  it("conseille un modèle à la mesure de la mémoire", () => {
    expect([2, 8, 16, 32].map((memory) => recommended(memory).id)).toEqual(["qwen2.5-0.5b", "qwen2.5-1.5b", "qwen2.5-1.5b", "qwen2.5-7b"]);
  });

  it("dit pourquoi il est indisponible", async () => {
    const { assistant } = setUp({ check: async () => "Composant absent" });
    await assistant.ready();
    expect(assistant.status()).toMatchObject({ available: false, reason: "Composant absent", active: null });
  });

  it("préfère le modèle conseillé, sinon le plus gros installé", () => {
    const { assistant } = setUp();
    install(MODELS[2]);
    expect(assistant.status().active).toBe("qwen2.5-7b");
    install(MODELS[1]);
    expect(assistant.status().active).toBe("qwen2.5-1.5b");
  });

  it("refuse un téléchargement tronqué, et annonce la fin", async () => {
    const { assistant, seen } = setUp({ request: async () => new Response("trop court") });
    await expect(assistant.download("qwen2.5-0.5b")).rejects.toThrow("incomplet");
    expect(existsSync(`${modelFile(folder, MODELS[0])}.part`)).toBe(false);
    expect(seen[0].downloading).toEqual({ id: "qwen2.5-0.5b", percent: 0 });
    expect(seen.at(-1)!.downloading).toBeNull();
  });

  it("reprend un téléchargement coupé là où il en était", async () => {
    const part = `${modelFile(folder, MODELS[0])}.part`;
    writeFileSync(part, "");
    truncateSync(part, MODELS[0].sizeMb * 1024 * 1024 - 3);
    const request = vi.fn<typeof fetch>(async () => new Response("fin", { status: 206 }));
    const { assistant } = setUp({ request });
    await assistant.download("qwen2.5-0.5b");
    expect(request.mock.calls[0][1]?.headers).toEqual({ range: `bytes=${MODELS[0].sizeMb * 1024 * 1024 - 3}-` });
    expect(assistant.status().active).toBe("qwen2.5-0.5b");
  });

  it("s'arrête sans erreur quand l'utilisateur annule", async () => {
    const request = vi.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("arrêt")))));
    const { assistant } = setUp({ request });
    const download = assistant.download("qwen2.5-0.5b");
    await vi.waitFor(() => expect(request).toHaveBeenCalled());
    await expect(assistant.download("qwen2.5-1.5b")).rejects.toThrow("déjà en cours");
    assistant.cancelDownload();
    await expect(download).resolves.toBeUndefined();
  });

  it("charge le modèle une fois, répond dans l'ordre, et le libère quand on le supprime", async () => {
    install(MODELS[1]);
    const { assistant, options, runner } = setUp();
    expect(await Promise.all([assistant.ask("a"), assistant.ask("b")])).toEqual(["réponse à a", "réponse à b"]);
    expect(options.load).toHaveBeenCalledTimes(1);
    await assistant.remove("qwen2.5-1.5b");
    expect(runner.dispose).toHaveBeenCalledTimes(1);
    await expect(assistant.ask("c")).rejects.toThrow("Aucun modèle");
  });
});
