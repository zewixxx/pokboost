/** Auto-contrôle de l'application : stockage, cohérence des mains, des analyses et des calculs. Chaque problème vient avec son remède. */
import { parseCards } from "../core/cards";
import { icm } from "../core/icm/icm";
import { ANALYSIS_VERSION } from "../core/analysis/types";
import { parseRange } from "../core/range";
import { COUNTERS } from "../core/stats/facts";
import { engine, workersAvailable } from "../workers/engine";
import { startAnalysis } from "./analyst";
import { database } from "./db";
import { desktop } from "./desktop";
import { folderAccess } from "./files";
import { deleteHands, describe, folders, GAP_TOLERANCE } from "./importer";
import { incidents } from "./incidents";
import { forgetAnalyses, handsById, library, needsAnalysis, rebuildIndex } from "./library";

export type CheckStatus = "ok" | "attention" | "probleme";

export interface Check {
  id: string;
  title: string;
  status: CheckStatus;
  message: string;
  /** Mains concernées, pour aller les voir. */
  handIds?: string[];
  fix?: { label: string; /** Demande une confirmation : des données disparaissent. */ danger?: boolean; run: () => Promise<void> };
}

const count = (value: number, one: string, many = `${one}s`) => `${new Intl.NumberFormat("fr-FR").format(value)} ${value >= 2 ? many : one}`;

async function storage(): Promise<Check[]> {
  const db = await database();
  if (!db.persistent)
    return [{ id: "stockage", title: "Stockage", status: "probleme", message: "Le navigateur refuse d'enregistrer : tout sera perdu à la fermeture. Quitte la navigation privée, ou autorise le stockage pour ce site." }];
  const probe = `${Date.now()}`;
  await db.write([{ store: "kv", put: [["diagnostic", probe]] }]);
  const same = (await db.get<string>("kv", "diagnostic")) === probe;
  await db.write([{ store: "kv", remove: ["diagnostic"] }]);
  if (!same) return [{ id: "stockage", title: "Stockage", status: "probleme", message: "Ce qui est écrit ne se relit pas correctement. Fais une sauvegarde, puis redémarre l'appareil." }];

  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  const full = estimate?.quota ? (estimate.usage ?? 0) / estimate.quota : 0;
  const checks: Check[] = [
    full > 0.8
      ? { id: "stockage", title: "Stockage", status: "attention", message: "L'espace accordé par le navigateur est presque plein. Fais une sauvegarde, puis retire les mains d'entraînement." }
      : { id: "stockage", title: "Stockage", status: "ok", message: "Lecture et écriture fonctionnent." },
  ];
  // La version Windows a son propre dossier : le système ne l'efface jamais de lui-même.
  if (!desktop() && navigator.storage?.persisted && !(await navigator.storage.persisted()))
    checks.push({
      id: "protection",
      title: "Protection des données",
      status: "attention",
      message: "Si l'appareil manque de place, le navigateur a le droit d'effacer les données des sites. Demande-lui de garder les tiennes.",
      fix: { label: "Protéger mes données", run: async () => void (await navigator.storage.persist()) },
    });
  return checks;
}

/** Relit chaque main et compare avec ce que l'application en a retenu. */
async function hands(onHands: (done: number, total: number) => void): Promise<Check[]> {
  const db = await database();
  const state = library.get();
  const rows = new Map(state.rows.map((row) => [row.id, row]));
  const ids = await db.keys("hands");
  const unbalanced: string[] = [];
  const undated: string[] = [];
  let drifted = 0;
  const totals = new Map<string, number[]>();
  const tomorrow = Date.now() + 86_400_000;

  for (let i = 0; i < ids.length; i += 400) {
    for (const { hand, row, gap, opponents } of await describe(await handsById(ids.slice(i, i + 400)))) {
      if (gap > GAP_TOLERANCE) unbalanced.push(hand.id);
      const at = Date.parse(hand.playedAt);
      if (Number.isNaN(at) || at > tomorrow) undated.push(hand.id);
      const kept = rows.get(hand.id);
      if (!kept || Math.abs(kept.net - row.net) > 0.005 || kept.position !== row.position || kept.handClass !== row.handClass) drifted++;
      for (const { name, counters } of opponents) {
        const key = `${hand.room}|${name}`;
        const sum = totals.get(key) ?? COUNTERS.map(() => 0);
        counters.forEach((value, k) => (sum[k] += value));
        totals.set(key, sum);
      }
    }
    onHands(Math.min(ids.length, i + 400), ids.length);
  }
  const orphans = state.rows.length - (ids.length - [...ids].filter((id) => !rows.has(id)).length);
  const wrongPlayers = [...state.players.values()].filter((player) => player.counters.some((value, k) => value !== (totals.get(player.key)?.[k] ?? 0))).length;
  const repair = { label: "Réparer l'index", run: async () => void (await rebuildIndex(describe)) };

  return [
    drifted || orphans > 0
      ? { id: "index", title: "Index des mains", status: "probleme", message: `${count(drifted + Math.max(0, orphans), "main mal répertoriée", "mains mal répertoriées")} : les statistiques peuvent être fausses.`, fix: repair }
      : { id: "index", title: "Index des mains", status: "ok", message: `${count(ids.length, "main relue", "mains relues")}, tout concorde.` },
    unbalanced.length
      ? {
          id: "comptes",
          title: "Comptes des pots",
          status: "attention",
          message: `Dans ${count(unbalanced.length, "main")}, les gains ne correspondent pas aux mises. Elles viennent sans doute d'un fichier inhabituel.`,
          handIds: unbalanced,
          fix: { label: "Retirer ces mains", danger: true, run: () => deleteHands(unbalanced) },
        }
      : { id: "comptes", title: "Comptes des pots", status: "ok", message: "Dans chaque main, les gains correspondent aux mises." },
    ...(undated.length
      ? [{ id: "dates", title: "Dates", status: "attention", message: `${count(undated.length, "main a une date impossible", "mains ont une date impossible")} : elles faussent les courbes.`, handIds: undated, fix: { label: "Retirer ces mains", danger: true, run: () => deleteHands(undated) } } satisfies Check]
      : []),
    wrongPlayers
      ? { id: "adversaires", title: "Fiches des adversaires", status: "probleme", message: `${count(wrongPlayers, "fiche ne correspond", "fiches ne correspondent")} plus aux mains jouées.`, fix: { ...repair, label: "Recalculer les fiches" } }
      : { id: "adversaires", title: "Fiches des adversaires", status: "ok", message: `${count(state.players.size, "fiche vérifiée", "fiches vérifiées")}.` },
  ];
}

function analyses(): Check {
  const title = "Résultats d'analyse";
  const state = library.get();
  const broken: string[] = [];
  for (const record of state.decisions.values()) {
    if (record.version !== ANALYSIS_VERSION) continue;
    const sum = record.decisions.reduce((total, decision) => total + decision.evLoss, 0);
    const odd = record.decisions.some((decision) => !Number.isFinite(decision.evLoss) || decision.evLoss < 0 || decision.handId !== record.handId);
    if (odd || Math.abs(sum - record.evLoss) > 0.02 * Math.max(1, record.decisions.length)) broken.push(record.handId);
  }
  if (broken.length)
    return {
      id: "analyses",
      title,
      status: "probleme",
      message: `${count(broken.length, "analyse incohérente", "analyses incohérentes")} : pertes impossibles, ou total qui ne tombe pas juste.`,
      handIds: broken,
      fix: {
        label: "Les recalculer",
        run: async () => {
          await forgetAnalyses(broken);
          void startAnalysis();
        },
      },
    };
  const waiting = state.rows.filter((row) => needsAnalysis(state, row)).length;
  if (waiting) return { id: "analyses", title, status: "attention", message: `${count(waiting, "main attend", "mains attendent")} d'être analysée${waiting >= 2 ? "s" : ""}.`, fix: { label: "Analyser", run: async () => void startAnalysis() } };
  return { id: "analyses", title, status: "ok", message: `${count(state.decisions.size, "analyse cohérente", "analyses cohérentes")}.` };
}

/** Trois calculs dont le résultat est connu d'avance. */
async function calculations(): Promise<Check> {
  const title = "Calculs";
  const started = performance.now();
  const versus = async (a: string, b: string, board = "") => (await engine.run("equity", { ranges: [parseRange(a).range, parseRange(b).range], board: parseCards(board) }))?.equity[0] ?? NaN;
  const [aces, flush] = [await versus("AA", "KK"), await versus("AhKh", "QdQc", "2h7h9s")];
  const shares = icm([5000, 3000, 2000], [50, 30, 20]);
  const milliseconds = Math.round(performance.now() - started);
  const right = Math.abs(aces - 0.8195) < 0.001 && flush > 0.5 && flush < 0.6 && Math.abs(shares.reduce((sum, value) => sum + value, 0) - 100) < 1e-6;
  if (!right) return { id: "calculs", title, status: "probleme", message: "Un calcul de contrôle donne un résultat faux. Recharge l'application ; si cela continue, change de navigateur." };
  if (!workersAvailable()) return { id: "calculs", title, status: "attention", message: "Les résultats sont justes, mais ce navigateur calcule sur le même fil que l'affichage : l'écran peut se figer." };
  return { id: "calculs", title, status: "ok", message: `Résultats justes, en ${count(milliseconds, "milliseconde")}.` };
}

async function tracked(): Promise<Check[]> {
  const list = folders.get();
  if (list.length === 0) return [];
  const lost: string[] = [];
  for (const folder of list) {
    const reachable = folder.dir
      ? await desktop()
          ?.listFiles(folder.dir)
          .then(() => true)
          .catch(() => false)
      : folder.handle && (await folderAccess(folder.handle, false).catch(() => false));
    if (!reachable) lost.push(folder.name);
  }
  return [
    lost.length
      ? { id: "dossiers", title: "Dossiers suivis", status: "attention", message: `Accès à redonner : ${lost.join(", ")}. Ouvre Importer, puis clique sur « Relire ».` }
      : { id: "dossiers", title: "Dossiers suivis", status: "ok", message: `${count(list.length, "dossier accessible", "dossiers accessibles")}.` },
  ];
}

function recentIncidents(): Check {
  const week = Date.now() - 7 * 86_400_000;
  const recent = incidents.get().filter((incident) => Date.parse(incident.at) > week).length;
  return recent
    ? { id: "incidents", title: "Incidents", status: "attention", message: `${count(recent, "incident noté", "incidents notés")} cette semaine, détaillé${recent >= 2 ? "s" : ""} plus bas.` }
    : { id: "incidents", title: "Incidents", status: "ok", message: "Aucun cette semaine." };
}

/** Lance tous les contrôles. `onProgress` va de 0 à 1. */
export async function runDiagnostic(onProgress?: (part: number) => void): Promise<Check[]> {
  const checks: Check[] = [];
  const step = async (title: string, work: () => Promise<Check[]>) => {
    try {
      checks.push(...(await work()));
    } catch (error) {
      checks.push({ id: title, title, status: "probleme", message: `Contrôle impossible : ${error instanceof Error ? error.message : String(error)}` });
    }
  };
  await step("Stockage", storage);
  onProgress?.(0.1);
  await step("Mains", () => hands((done, total) => onProgress?.(0.1 + 0.7 * (done / Math.max(1, total)))));
  onProgress?.(0.8);
  await step("Résultats d'analyse", async () => [analyses()]);
  await step("Calculs", async () => [await calculations()]);
  onProgress?.(0.95);
  await step("Dossiers suivis", tracked);
  checks.push(recentIncidents());
  onProgress?.(1);
  return checks;
}
