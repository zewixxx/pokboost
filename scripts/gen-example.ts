/**
 * Prépare la session d'exemple : joue les mains, les analyse, et écrit src/data/example-session.json.
 * À relancer quand les règles d'analyse changent (ANALYSIS_VERSION).
 * Usage : npx vite-node scripts/gen-example.ts [graine] [essai]   (une à deux minutes)
 * Avec « essai », rien n'est écrit : utile pour choisir une graine.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { analyzeHand } from "../src/core/analysis/analyze";
import { findLeaks, type DecisionSummary } from "../src/core/analysis/leaks";
import { playExample, type ExamplePart } from "../src/core/table/example";
import { recordOf } from "../src/core/analysis/record";
import { COUNTERS, type Counters } from "../src/core/stats/facts";
import { profileOf } from "../src/core/stats/profiles";
import { describeHand } from "../src/workers/tasks";

// Les Sit & Go s'arrêtent d'eux-mêmes à la place obtenue : 200 mains sont une limite jamais atteinte.
const day = (number: number, hour: number) => `2026-01-${String(number).padStart(2, "0")}T${hour}:05:00.000Z`;
const parts: ExamplePart[] = [
  { mode: "cash6", name: "Exemple · Cash 6-max", hands: 80, startedAt: day(2, 19), habits: { opensWide: 0.75, callsInBlinds: 0.6, paysOff: 0.5 } },
  { mode: "sng6", name: "Exemple · Sit & Go", hands: 200, startedAt: day(5, 20), habits: { opensWide: 0.6, callsInBlinds: 0.5, paysOff: 0.3 } },
  { mode: "cash6", name: "Exemple · Cash 6-max (2)", hands: 80, startedAt: day(9, 19), habits: { opensWide: 0.4, callsInBlinds: 0.6, paysOff: 0.5 } },
  { mode: "sng6", name: "Exemple · Sit & Go (2)", hands: 200, startedAt: day(12, 18), habits: { opensWide: 0.2, callsInBlinds: 0.5, paysOff: 0.3 } },
  { mode: "cash6", name: "Exemple · Cash 6-max (3)", hands: 80, startedAt: day(14, 20), habits: { opensWide: 0.1, callsInBlinds: 0.6, paysOff: 0.5 } },
];

const seed = Number(process.argv[2] ?? 104);
const started = Date.now();
const round = (_key: string, value: unknown) => (typeof value === "number" ? Math.round(value * 1000) / 1000 : value);
// Arrondir d'abord, analyser ensuite : l'application refera le détail à partir de ces montants, et doit trouver les mêmes verdicts.
const { hands, results } = JSON.parse(JSON.stringify(playExample(parts, "Toi", seed), round)) as ReturnType<typeof playExample>;
const records = hands.map((hand) => recordOf({ hand, analysis: analyzeHand(hand, { power: "normale" }) }));
const file = resolve(import.meta.dirname, "../src/data/example-session.json");
const text = JSON.stringify({ hands, results, records }, round);
if (process.argv[3] !== "essai") writeFileSync(file, text);

const decisions: DecisionSummary[] = records.flatMap((record) => record.decisions);
console.log(`graine ${seed} : ${hands.length} mains, ${decisions.length} décisions, ${Math.round(text.length / 1024)} Ko, ${Math.round((Date.now() - started) / 1000)} s`);
console.log(`résultat : ${hands.reduce((sum, hand) => sum + hand.net[hand.hero], 0).toFixed(1)} bb`, results.map((result) => result.place));
for (const leak of findLeaks(decisions, hands.length).slice(0, 8)) console.log(leak.nature, leak.trend, leak.title, leak.count, leak.opportunities, leak.cost.toFixed(1));

const players = new Map<string, number[]>();
for (const hand of hands)
  for (const { name, counters } of describeHand(hand)?.opponents ?? []) {
    const total = players.get(name) ?? COUNTERS.map(() => 0);
    counters.forEach((count, i) => (total[i] += count));
    players.set(name, total);
  }
for (const [name, total] of players) {
  const counters = Object.fromEntries(COUNTERS.map((key, i) => [key, total[i]])) as Counters;
  console.log(name, profileOf(counters).label, total[0]);
}
