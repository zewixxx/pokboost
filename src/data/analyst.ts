/** Analyse de fond : passe en revue toutes les mains non analysées, sans bloquer l'application. */
import type { VillainProfile } from "../core/analysis/model";
import type { FinishedAnalysis } from "../core/analysis/record";
import { ANALYSIS_VERSION, type HandAnalysis } from "../core/analysis/types";
import { COUNTERS, type Counters } from "../core/stats/facts";
import type { Hand } from "../core/hand/types";
import { profileOf, type ProfileId } from "../core/stats/profiles";
import { Cancelled, Channel, engine } from "../workers/engine";
import { reportIncident } from "./incidents";
import { handById, library, needsAnalysis, playerKey, savedAnalysis, saveAnalyses, type PlayerRecord } from "./library";
import { settings } from "./settings";
import { createStore } from "./store";

export interface AnalystState {
  running: boolean;
  done: number;
  total: number;
  /** Secondes restantes estimées. */
  remaining: number | null;
}

const IDLE: AnalystState = { running: false, done: 0, total: 0, remaining: null };
export const analyst = createStore<AnalystState>(IDLE);

const cores = (): number => (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 4;

export function workerCount(): number {
  const total = cores();
  const { effort } = settings.get();
  return effort === "discret" ? 1 : effort === "equilibre" ? Math.max(1, Math.min(6, Math.floor(total / 2))) : Math.max(1, Math.min(12, total - 1));
}

let channels: Channel[] = [];
let generation = 0;
/** Mains à analyser, et toutes celles déjà demandées pendant ce passage. */
let queue: string[] = [];
let asked = new Set<string>();
/** Embauche des calculs en parallèle tant qu'il reste du travail ; défini pendant un passage. */
let recruit = () => {};
/** Passage en cours : il se termine après son dernier enregistrement. */
let current: Promise<void> = Promise.resolve();

export const pendingHands = (): string[] => {
  const state = library.get();
  return state.rows.filter((row) => needsAnalysis(state, row)).map((row) => row.id);
};

function enqueue(ids: readonly string[]): number {
  const fresh = ids.filter((id) => !asked.has(id));
  for (const id of fresh) asked.add(id);
  queue.push(...fresh);
  return fresh.length;
}

/** Lance l'analyse de tout ce qui manque. Si elle tourne déjà, les nouvelles mains rejoignent la file. */
export function startAnalysis(ids: readonly string[] = pendingHands()): Promise<void> {
  if (analyst.get().running) {
    if (enqueue(ids)) {
      analyst.set((state) => ({ ...state, total: asked.size }));
      recruit();
    }
    return current;
  }
  queue = [];
  asked = new Set();
  if (enqueue(ids)) current = analyzeQueue();
  return current;
}

async function analyzeQueue(): Promise<void> {
  const run = ++generation;
  const startedAt = Date.now();
  let done = 0;
  let finished: FinishedAnalysis[] = [];
  let lastFlush = Date.now();
  analyst.set({ running: true, done, total: asked.size, remaining: null });

  const flush = async () => {
    const batch = finished;
    finished = [];
    lastFlush = Date.now();
    await saveAnalyses(batch);
  };

  const { precision, profile } = settings.get();
  const work = async (channel: Channel) => {
    while (queue.length && run === generation) {
      const id = queue.shift()!;
      const hand = await handById(id);
      if (hand) {
        let analysis: HandAnalysis | null = null;
        try {
          analysis = await channel.run("analyze", { hand, options: { power: precision, profile } });
        } catch (error) {
          if (error instanceof Cancelled) return;
          // Une main qui pose problème est notée comme vue : elle ne bloque pas les autres.
          reportIncident("analyse", `Analyse impossible (${id})`, error);
        }
        // Ranger après l'attente seulement : pendant le calcul, un enregistrement a pu vider la liste.
        finished.push({ hand, analysis });
      }
      done++;
      if (run !== generation) return;
      const total = asked.size;
      const elapsed = (Date.now() - startedAt) / 1000;
      analyst.set({ running: true, done, total, remaining: done >= 5 ? Math.round((elapsed / done) * (total - done)) : null });
      if (finished.length >= 40 || Date.now() - lastFlush > 2000) await flush();
    }
  };

  const jobs = new Set<Promise<void>>();
  let failure: unknown;
  recruit = () => {
    while (queue.length && jobs.size < workerCount()) {
      const channel = new Channel();
      channels.push(channel);
      const job: Promise<void> = work(channel)
        .catch((error: unknown) => {
          failure ??= error;
        })
        .finally(() => {
          channel.stop();
          jobs.delete(job);
        });
      jobs.add(job);
    }
  };
  recruit();
  try {
    while (jobs.size) await Promise.race(jobs);
    await flush();
    if (failure) throw failure;
  } catch (error) {
    reportIncident("analyse", "L'analyse s'est arrêtée", error);
  } finally {
    if (run === generation) {
      channels = [];
      recruit = () => {};
      analyst.set(IDLE);
    }
  }
}

/** Met l'analyse en pause. La promesse se résout quand ce qui est fait est enregistré. */
export function pauseAnalysis(): Promise<void> {
  generation++;
  queue = [];
  recruit = () => {};
  channels.forEach((channel) => channel.stop());
  channels = [];
  analyst.set(IDLE);
  return current;
}

export const countersOf = (record: PlayerRecord): Counters =>
  Object.fromEntries(COUNTERS.map((key, i) => [key, record.counters[i] ?? 0])) as Counters;

const STYLE_OF: Record<ProfileId, VillainProfile | undefined> = {
  inconnu: undefined,
  nit: "serre",
  tag: "standard",
  lag: "agressif",
  station: "large",
  maniaque: "agressif",
  passif: "passif",
};

/** Profil réel de chaque joueur de la main, quand ses statistiques sont fiables. */
export const knownProfiles = (hand: Hand): (VillainProfile | undefined)[] =>
  hand.players.map((player, i) => {
    if (i === hand.hero) return undefined;
    const record = library.get().players.get(playerKey(hand.room, player.name));
    return record ? STYLE_OF[profileOf(countersOf(record)).id] : undefined;
  });

export interface ReviewContext {
  profile: VillainProfile;
  /** Utilise les statistiques réelles des adversaires connus. */
  adapt: boolean;
}

/** Analyse d'une main affichée à l'écran. Le contexte habituel est gardé, les autres ne sont pas enregistrés. */
export async function reviewHand(hand: Hand, context: ReviewContext, channel: Channel = engine): Promise<HandAnalysis | null> {
  const { profile, precision } = settings.get();
  const usual = context.profile === profile && !context.adapt;
  if (usual) {
    const saved = await savedAnalysis(hand.id);
    if (saved && saved.version === ANALYSIS_VERSION && saved.profile === profile) return saved;
  }
  const analysis = await channel.run("analyze", {
    hand,
    options: { profile: context.profile, power: precision, ...(context.adapt ? { profiles: knownProfiles(hand) } : {}) },
  });
  if (usual && library.get().rows.some((row) => row.id === hand.id)) await saveAnalyses([{ hand, analysis }]);
  return analysis;
}
