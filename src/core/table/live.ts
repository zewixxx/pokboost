/** Une main en cours : distribution, tours de parole, règles de mise, fin de coup. Montants en bb. */
import type { Card } from "../cards";
import { positionsFor } from "../hand/positions";
import { settle, uncalledBet } from "../hand/pots";
import { applyAction, initialState, openStreet, toCall, type TableState } from "../hand/state";
import { BOARD_SIZE, STREETS, round4, type ActionType, type GameFormat, type Hand, type HandPost } from "../hand/types";
import { shuffle, type Rng } from "../rng";

export interface LiveSetup {
  id: string;
  format: GameFormat;
  sessionId: string;
  sessionName: string;
  playedAt: string;
  /** Dans l'ordre des sièges ; seuls les joueurs qui ont des jetons. */
  players: { name: string; stack: number }[];
  /** Indice du bouton et du héros dans `players` (-1 : aucun héros). */
  button: number;
  hero: number;
  ante: number;
  /** Valeur de la grosse blinde, pour l'affichage et l'historique. */
  bigBlind: number;
  level?: string;
  rng: Rng;
  /** Cartes imposées (tests, exercices), dans l'ordre des joueurs. */
  holes?: (readonly [Card, Card] | null)[];
  board?: Card[];
}

export interface Legal {
  toCall: number;
  canCheck: boolean;
  canRaise: boolean;
  /** Total minimal et maximal d'une mise ou relance sur la rue. */
  minTo: number;
  maxTo: number;
}

export class LiveHand {
  readonly hand: Hand;
  readonly state: TableState;
  /** Cartes de tous les joueurs (celles des adversaires restent cachées dans `hand`). */
  readonly holes: [Card, Card][];
  /** Joueur dont c'est le tour, -1 si la main est finie. */
  toAct = -1;
  finished = false;
  showdown = false;

  private readonly fullBoard: Card[];
  private pending: boolean[];
  /** Joueurs qui ne peuvent plus que suivre : la dernière relance était un tapis trop court. */
  private locked: boolean[];
  private minRaise = 1;

  constructor(setup: LiveSetup) {
    const count = setup.players.length;
    const positions = positionsFor(count);
    const smallBlind = count === 2 ? setup.button : (setup.button + 1) % count;
    const bigBlind = (smallBlind + 1) % count;
    // Le premier à parler suit la grosse blinde ; en duel, c'est le bouton.
    const first = (bigBlind + 1) % count;

    const deck: Card[] = Array.from({ length: 52 }, (_, card) => card);
    const fixed = new Set<Card>([...(setup.holes ?? []).flatMap((cards) => (cards ? [...cards] : [])), ...(setup.board ?? [])]);
    const free = shuffle(setup.rng, deck.filter((card) => !fixed.has(card)));
    this.holes = setup.players.map((_, i) => {
      const given = setup.holes?.[i];
      return given ? [given[0], given[1]] : [free.pop()!, free.pop()!];
    });
    this.fullBoard = [...(setup.board ?? [])];
    while (this.fullBoard.length < 5) this.fullBoard.push(free.pop()!);

    const posts: HandPost[] = [];
    const left = setup.players.map((player) => player.stack);
    const post = (player: number, kind: HandPost["kind"], amount: number) => {
      const value = round4(Math.min(amount, left[player]));
      if (value <= 0) return;
      left[player] = round4(left[player] - value);
      posts.push({ player, kind, amount: value });
    };
    if (setup.ante > 0) setup.players.forEach((_, i) => post(i, "ante", setup.ante));
    post(smallBlind, "sb", 0.5);
    post(bigBlind, "bb", 1);

    this.hand = {
      id: setup.id,
      room: "entrainement",
      format: setup.format,
      sessionId: setup.sessionId,
      sessionName: setup.sessionName,
      playedAt: setup.playedAt,
      tableSize: count,
      ...(setup.level ? { level: setup.level } : {}),
      currency: "",
      bigBlind: setup.bigBlind,
      smallBlind: 0.5,
      ante: setup.ante,
      button: setup.button,
      hero: setup.hero,
      players: setup.players.map((player, i) => ({
        name: player.name,
        seat: i + 1,
        position: positions[(i - first + count) % count],
        stack: round4(player.stack),
        cards: i === setup.hero ? this.holes[i] : null,
      })),
      posts,
      actions: [],
      board: [],
      collected: new Array(count).fill(0),
      returned: new Array(count).fill(0),
      rake: 0,
      net: new Array(count).fill(0),
    };
    this.state = initialState(this.hand);
    this.pending = this.state.allIn.map((allIn) => !allIn);
    this.locked = new Array(count).fill(false);
    this.advance((first - 1 + count) % count);
  }

  legal(player = this.toAct): Legal {
    const { state } = this;
    const call = toCall(state, player);
    const maxTo = round4(state.stacks[player] + state.bets[player]);
    const others = state.stacks.some((stack, i) => i !== player && !state.folded[i] && !state.allIn[i] && stack > 0);
    const canRaise = !this.locked[player] && others && maxTo > state.currentBet + 0.0001;
    const minTo = round4(Math.min(maxTo, state.currentBet > 0 ? state.currentBet + this.minRaise : 1));
    return { toCall: call, canCheck: call <= 0.0001, canRaise, minTo, maxTo };
  }

  /** Joue une action. `to` : total visé sur la rue, pour une mise ou une relance. */
  act(type: ActionType, to = 0): void {
    if (this.finished || this.toAct < 0) throw new Error("La main est terminée");
    const player = this.toAct;
    const { state } = this;
    const legal = this.legal(player);
    let kind = type;
    if (kind === "fold" && legal.canCheck) kind = "check";
    if (kind === "check" && !legal.canCheck) kind = "fold";
    if (kind === "call" && legal.canCheck) kind = "check";
    if ((kind === "bet" || kind === "raise") && !legal.canRaise) kind = legal.canCheck ? "check" : "call";

    const before = state.currentBet;
    let amount = 0;
    if (kind === "call") amount = legal.toCall;
    else if (kind === "bet" || kind === "raise") {
      const target = round4(Math.min(legal.maxTo, Math.max(legal.minTo, to)));
      amount = round4(target - state.bets[player]);
      kind = before > 0 ? "raise" : "bet";
    }
    const action = {
      player,
      street: state.street,
      type: kind,
      amount,
      to: kind === "fold" || kind === "check" ? state.bets[player] : round4(state.bets[player] + amount),
      allIn: amount > 0 && state.stacks[player] - amount <= 0.0001,
    };
    this.hand.actions.push(action);
    applyAction(state, action);
    this.pending[player] = false;

    if (kind === "bet" || kind === "raise") {
      const increment = round4(state.bets[player] - before);
      const full = increment >= this.minRaise - 0.0001;
      for (let i = 0; i < this.pending.length; i++) {
        if (i === player || state.folded[i] || state.allIn[i]) continue;
        // Un tapis inférieur à la relance minimale ne rouvre pas les enchères à ceux qui ont déjà parlé.
        this.locked[i] = full ? false : !this.pending[i];
        this.pending[i] = true;
      }
      if (full) this.minRaise = increment;
    }
    this.advance(player);
  }

  private advance(from: number): void {
    const { state } = this;
    const count = state.stacks.length;
    for (;;) {
      const alive = state.folded.flatMap((folded, i) => (folded ? [] : [i]));
      if (alive.length === 1) return this.finish();
      for (let step = 1; step <= count; step++) {
        const i = (from + step) % count;
        if (!this.pending[i] || state.folded[i] || state.allIn[i]) continue;
        const free = toCall(state, i) <= 0.0001;
        // Seul joueur capable de miser et rien à payer : il n'a plus de décision à prendre.
        if (free && alive.every((j) => j === i || state.allIn[j])) continue;
        this.toAct = i;
        return;
      }
      // Rue terminée.
      const index = STREETS.indexOf(state.street);
      if (index === 3) {
        this.showdown = true;
        return this.finish();
      }
      const next = STREETS[index + 1];
      this.hand.board = this.fullBoard.slice(0, BOARD_SIZE[next]);
      openStreet(state, next, this.hand.board);
      this.minRaise = 1;
      this.pending = state.allIn.map((allIn, i) => !allIn && !state.folded[i]);
      this.locked.fill(false);
      from = this.hand.button;
    }
  }

  private finish(): void {
    const { hand, state } = this;
    this.toAct = -1;
    this.finished = true;
    const invested = [...state.invested];
    const uncalled = uncalledBet(invested);
    if (uncalled) {
      invested[uncalled.player] = round4(invested[uncalled.player] - uncalled.amount);
      hand.returned[uncalled.player] = uncalled.amount;
    }
    const won = settle(invested, state.folded, this.holes, hand.board);
    won.forEach((amount, i) => {
      hand.collected[i] = amount;
      hand.net[i] = round4(amount - invested[i]);
    });
    if (this.showdown) state.folded.forEach((folded, i) => !folded && (hand.players[i].cards = this.holes[i]));
  }
}
