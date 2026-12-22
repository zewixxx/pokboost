/**
 * La partie en cours. Elle vit hors de l'écran : on peut aller consulter un tableau et revenir
 * exactement où on en était. Les adversaires ne voient jamais les cartes du joueur.
 */
import type { DecisionReview } from "../../core/analysis/types";
import { comboIndex, COMBO_COUNT } from "../../core/combos";
import type { Hand, HandAction } from "../../core/hand/types";
import { classToCombo } from "../../core/range";
import { createRng, randomSeed, type Rng } from "../../core/rng";
import { BOT_STYLES, decide, TableMemory } from "../../core/table/bots";
import type { ActionType } from "../../core/hand/types";
import { createSession, dealHand, settleHand, type DealtHand, type GameMode, type OpponentMix, type SessionState } from "../../core/table/session";
import { reviewHand } from "../../data/analyst";
import { addHands } from "../../data/importer";
import { reportIncident } from "../../data/incidents";
import { handsPlayed } from "../../data/personal";
import { persisted } from "../../data/persisted";
import { settings } from "../../data/settings";
import { createStore } from "../../data/store";
import { Cancelled, Channel } from "../../workers/engine";

export interface Odds {
  /** Équité nécessaire pour payer (0 à 1), 0 s'il n'y a rien à payer. */
  needed: number;
  /** Équité estimée contre les ranges adverses ; `null` pendant le calcul. */
  equity: number | null;
  /** Cotes du pot en clair : « 3,2 contre 1 ». */
  ratio: number;
}

export interface GameView {
  session: SessionState;
  dealt: DealtHand;
  /** Change à chaque action : la main, elle, est modifiée sur place. */
  tick: number;
  /** Nombre de cartes communes déjà retournées (les tapis payés se dévoilent pas à pas). */
  shown: number;
  /** Dernière action de chaque joueur sur la rue affichée. */
  last: Record<number, HandAction>;
  odds: Odds | null;
  /** Commentaires du coach sur les décisions de cette main. */
  reviews: DecisionReview[];
  reviewing: boolean;
  /** La main est finie et ses comptes sont reportés sur la partie. */
  over: boolean;
  /** Mains de cette partie, la plus récente en dernier. */
  played: PlayedHand[];
}

export interface PlayedHand {
  id: string;
  net: number;
}

interface SavedGame {
  session: SessionState;
  played: PlayedHand[];
}

/** Adversaires choisis pour la dernière partie : « Rejouer » garde les mêmes. */
export const lineup = createStore<OpponentMix>("varie");

/** Partie à reprendre après une fermeture : l'état entre deux mains. */
export const savedGame = persisted<SavedGame | null>("partie", null);
export const game = createStore<GameView | null>(null);

const channel = new Channel();
let timer: ReturnType<typeof setTimeout> | undefined;
let memory: TableMemory | null = null;
let rng: Rng = createRng(1);

const THINKING = 620;
const REVEAL = 750;

const patch = (changes: Partial<GameView>) => game.set((view) => view && { ...view, ...changes });

export function startGame(mode: GameMode, mix: OpponentMix): void {
  const session = createSession(mode, settings.get().playerName.trim() || "Toi", mix, randomSeed(), new Date().toISOString());
  lineup.set(mix);
  savedGame.set({ session, played: [] });
  deal(session, []);
}

export function resumeGame(): void {
  const saved = savedGame.get();
  if (saved && !saved.session.finished) deal(saved.session, saved.played);
}

/** Quitte la table. La partie terminée ou abandonnée n'est plus proposée à la reprise. */
export function leaveGame(): void {
  clearTimeout(timer);
  channel.stop();
  memory = null;
  game.set(null);
  savedGame.set(null);
}

function deal(session: SessionState, played: PlayedHand[]): void {
  clearTimeout(timer);
  channel.stop();
  const seed = randomSeed();
  const dealt = dealHand(session, seed, new Date().toISOString());
  memory = new TableMemory(
    dealt.live.hand,
    dealt.seats.map((seat) => session.seats[seat].style ?? "standard"),
  );
  rng = createRng(seed ^ 0x5bd1e995);
  game.set({ session, dealt, tick: 0, shown: 0, last: {}, odds: null, reviews: [], reviewing: false, over: false, played });
  step();
}

export function nextHand(): void {
  const view = game.get();
  if (!view) return;
  // Le héros s'est couché : on termine la main d'un coup avant de distribuer la suivante.
  if (!view.over) {
    if (!view.dealt.live.state.folded[view.dealt.live.hand.hero]) return;
    clearTimeout(timer);
    while (!view.dealt.live.finished) playBot(view);
    finish(view);
  }
  const { session, played } = game.get()!;
  if (!session.finished) deal(session, played);
}

function playBot(view: GameView): void {
  const { live, seats } = view.dealt;
  memory!.sync(live);
  const style = BOT_STYLES[view.session.seats[seats[live.toAct]].style ?? "standard"];
  const { type, to } = decide(live, memory!, style, rng);
  live.act(type, to);
}

/** Met l'écran à jour après une action : badges de la rue, cartes communes. */
function refresh(): void {
  const view = game.get();
  if (!view) return;
  const { live } = view.dealt;
  const { actions, board } = live.hand;
  const last: Record<number, HandAction> = {};
  for (const action of actions) if (action.street === live.state.street || action.type === "fold" || action.allIn) last[action.player] = action;
  // Une rue se découvre d'un coup ; plusieurs rues d'affilée (tapis payé) se dévoilent une par une.
  const jump = board.length - view.shown;
  patch({ tick: view.tick + 1, last, shown: jump > 3 || (jump > 1 && view.shown > 0) ? view.shown : board.length });
}

function step(): void {
  clearTimeout(timer);
  const view = game.get();
  if (!view) return;
  const { live } = view.dealt;
  const out = live.state.folded[live.hand.hero];

  if (view.shown < live.hand.board.length && !out) {
    timer = setTimeout(() => {
      patch({ shown: view.shown === 0 ? 3 : view.shown + 1 });
      step();
    }, REVEAL);
    return;
  }
  if (live.finished) {
    finish(view);
    return;
  }
  if (live.toAct === live.hand.hero) {
    void showOdds();
    return;
  }
  timer = setTimeout(
    () => {
      playBot(view);
      refresh();
      step();
    },
    out ? 130 : THINKING,
  );
}

export function act(type: ActionType, to = 0): void {
  const view = game.get();
  if (!view || view.dealt.live.toAct !== view.dealt.live.hand.hero) return;
  view.dealt.live.act(type, to);
  patch({ odds: null });
  refresh();
  if (settings.get().coach) void comment();
  step();
}

/** Copie de la main telle qu'elle est maintenant, pour l'analyser pendant que la partie continue. */
const snapshot = (hand: Hand): Hand => ({ ...hand, actions: [...hand.actions], board: [...hand.board], players: hand.players.map((player) => ({ ...player })) });

/** Avis du coach juste après une décision. */
async function comment(): Promise<void> {
  const view = game.get()!;
  const hand = snapshot(view.dealt.live.hand);
  patch({ reviewing: true });
  try {
    const analysis = await channel.run("analyze", { hand, options: { profile: settings.get().profile, power: settings.get().precision } });
    if (game.get()?.dealt !== view.dealt || !analysis) return;
    // Une analyse plus longue ne doit pas effacer un commentaire plus récent.
    if (analysis.decisions.length >= game.get()!.reviews.length) patch({ reviews: analysis.decisions });
  } catch (error) {
    if (!(error instanceof Cancelled)) reportIncident("analyse", "Le coach n'a pas pu commenter cette décision", error);
  } finally {
    if (game.get()?.dealt === view.dealt) patch({ reviewing: false });
  }
}

/** Cotes du pot et équité estimée au moment de jouer. */
async function showOdds(): Promise<void> {
  const view = game.get();
  if (!view || !settings.get().showOdds) return;
  const { live } = view.dealt;
  const { state, hand } = live;
  const { toCall } = live.legal();
  memory!.sync(live);
  const needed = toCall / (state.pot + toCall);
  patch({ odds: { needed, equity: null, ratio: toCall ? state.pot / toCall : 0 } });
  const ranges = memory!.comboRanges ?? memory!.classRanges.map((range) => classToCombo(range));
  const [a, b] = live.holes[hand.hero];
  const mine = new Float32Array(COMBO_COUNT);
  mine[comboIndex(a, b)] = 1;
  const rivals = ranges.filter((_, i) => i !== hand.hero && !state.folded[i]);
  try {
    const result = await channel.run("equity", { ranges: [mine, ...rivals], board: [...state.board], dead: [], samples: 12_000, seed: view.tick + 1 });
    const now = game.get();
    if (now?.dealt === view.dealt && now.odds && now.tick === view.tick) patch({ odds: { ...now.odds, equity: result?.equity[0] ?? null } });
  } catch (error) {
    if (!(error instanceof Cancelled)) reportIncident("analyse", "Équité non calculée", error);
  }
}

function finish(view: GameView): void {
  const { live } = view.dealt;
  const session = settleHand(view.session, view.dealt);
  const played = [...view.played, { id: live.hand.id, net: live.hand.net[live.hand.hero] }];
  patch({ session, played, over: true, odds: null, shown: live.hand.board.length, tick: view.tick + 1 });
  savedGame.set(session.finished ? null : { session, played });
  handsPlayed(1);
  void record(snapshot(live.hand), view.dealt);
}

/** Range la main dans la bibliothèque, puis l'analyse une fois pour toutes. */
async function record(hand: Hand, dealt: DealtHand): Promise<void> {
  try {
    await addHands([hand]);
    const { coach, autoAnalyze, profile } = settings.get();
    if (!coach && !autoAnalyze) return;
    const analysis = await reviewHand(hand, { profile, adapt: false });
    if (coach && analysis && game.get()?.dealt === dealt) patch({ reviews: analysis.decisions });
  } catch (error) {
    if (!(error instanceof Cancelled)) reportIncident("stockage", "Main d'entraînement non enregistrée", error);
  }
}
