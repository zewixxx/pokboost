/**
 * Session d'exemple : des mains jouées contre les adversaires simulés, pour découvrir l'application sans rien importer.
 * Elle est produite une fois pour toutes par `scripts/gen-example.ts`, jamais dans le navigateur.
 */
import { classOf } from "../combos";
import type { Hand, TournamentResult } from "../hand/types";
import { handPercentile } from "../handOrder";
import { createRng, type Rng } from "../rng";
import { BOT_STYLES, decide, TableMemory, type BotDecision } from "./bots";
import type { LiveHand } from "./live";
import { createSession, dealHand, heroPlace, MODES, settleHand, type GameMode } from "./session";

/** Mauvaises habitudes du héros, volontaires : elles doivent ressortir dans ses fuites. Valeur = fréquence. */
export interface Habits {
  /** Ouvre des mains trop faibles quand beaucoup de joueurs restent à parler. */
  opensWide: number;
  /** Paie les relances en blinde avec des mains trop faibles. */
  callsInBlinds: number;
  /** Paie les mises après le flop au lieu de passer. */
  paysOff: number;
}

export interface ExamplePart {
  mode: GameMode;
  name: string;
  hands: number;
  startedAt: string;
  habits: Habits;
}

const EARLY = new Set(["UTG", "HJ"]);

/** Toujours les mêmes adversaires, chacun avec son style : leurs fiches deviennent parlantes. */
const CAST = [
  { name: "Margot", style: "large" },
  { name: "Karim", style: "agressif" },
  { name: "Alix", style: "serre" },
  { name: "Victor", style: "passif" },
  { name: "Jade", style: "standard" },
] as const;

function heroHabit(live: LiveHand, habits: Habits, rng: Rng): BotDecision | null {
  const player = live.toAct;
  const { hand, state } = live;
  const legal = live.legal();
  if (state.street !== "preflop" || legal.maxTo < 20) return null;
  const { position } = hand.players[player];
  const strength = handPercentile(classOf(...live.holes[player]));
  const raises = hand.actions.filter((action) => action.type === "raise").length;
  const entered = hand.actions.some((action) => action.type === "call");
  if (raises === 0 && !entered && EARLY.has(position) && strength > 0.28 && strength < 0.8 && rng() < habits.opensWide) return { type: "raise", to: 2.5 };
  const blind = position === "SB" || position === "BB";
  if (raises === 1 && blind && strength > 0.45 && strength < 0.9 && legal.toCall < 3 && rng() < habits.callsInBlinds) return { type: "call", to: 0 };
  return null;
}

export interface ExampleSession {
  hands: Hand[];
  results: TournamentResult[];
}

export function playExample(parts: readonly ExamplePart[], heroName: string, seed: number): ExampleSession {
  const hands: Hand[] = [];
  const results: TournamentResult[] = [];
  parts.forEach((part, index) => {
    const sessionId = `exemple-${index + 1}`;
    let session = createSession(part.mode, heroName, "varie", seed + index * 7919, part.startedAt, CAST);
    const start = Date.parse(part.startedAt);
    for (let i = 0; i < part.hands && !session.finished; i++) {
      const handSeed = seed + index * 7919 + i * 104_729 + 1;
      const dealt = dealHand(session, handSeed, new Date(start + i * 55_000).toISOString());
      const { live } = dealt;
      const styles = dealt.seats.map((seat) => session.seats[seat].style ?? "standard");
      const memory = new TableMemory(live.hand, styles);
      const rng = createRng(handSeed ^ 0x5bd1e995);
      while (!live.finished) {
        memory.sync(live);
        const mine = live.toAct === live.hand.hero;
        const habit = mine ? heroHabit(live, part.habits, rng) : null;
        const { type, to } = habit ?? decide(live, memory, BOT_STYLES[styles[live.toAct]], rng);
        const pays = mine && type === "fold" && live.state.street !== "preflop" && live.legal().toCall < live.state.pot && rng() < part.habits.paysOff;
        live.act(pays ? "call" : type, to);
      }
      hands.push({ ...live.hand, id: `${sessionId}-${i + 1}`, room: "exemple", sessionId, sessionName: part.name });
      session = settleHand(session, dealt);
    }
    const { payouts, players, format } = MODES[part.mode];
    const place = heroPlace(session);
    if (payouts.length && place)
      results.push({ sessionId, room: "exemple", name: part.name, format, buyIn: 5, entrants: players, place, prize: Math.round((payouts[place - 1] ?? 0) * players * 4.5 * 100) / 100, bounties: 0, currency: "€", startedAt: part.startedAt });
  });
  return { hands, results };
}
