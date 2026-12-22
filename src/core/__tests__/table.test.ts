import { describe, expect, it } from "vitest";
import type { VillainProfile } from "../analysis/model";
import { parseCards } from "../cards";
import { buildFrames } from "../hand/state";
import { createRng } from "../rng";
import { addCounters, countersFor, emptyCounters, statById } from "../stats/facts";
import { BOT_STYLES, decide, TableMemory } from "../table/bots";
import { LiveHand } from "../table/live";
import { createSession, dealHand, settleHand } from "../table/session";

const live = (stacks: number[], options: Partial<ConstructorParameters<typeof LiveHand>[0]> = {}) =>
  new LiveHand({
    id: "t",
    format: "cash",
    sessionId: "s",
    sessionName: "s",
    playedAt: "2026-01-01T00:00:00Z",
    players: stacks.map((stack, i) => ({ name: `J${i}`, stack })),
    button: 0,
    hero: 0,
    ante: 0,
    bigBlind: 100,
    rng: createRng(1),
    ...options,
  });

const cards = (text: string) => parseCards(text) as [number, number];

describe("moteur de table", () => {
  it("respecte l'ordre de parole et l'option de la grosse blinde", () => {
    const t = live([100, 100, 100, 100]);
    expect(t.hand.players.map((p) => p.position)).toEqual(["BTN", "SB", "BB", "CO"]);
    expect(t.toAct).toBe(3);
    t.act("call");
    t.act("fold");
    t.act("call");
    expect(t.toAct).toBe(2);
    expect(t.legal().canCheck).toBe(true);
    expect(t.state.street).toBe("preflop");
    t.act("check");
    expect(t.state.street).toBe("flop");
    expect(t.toAct).toBe(1);
  });

  it("impose la relance minimale et plafonne au tapis", () => {
    const t = live([100, 100, 100]);
    t.act("raise", 3);
    expect(t.legal().minTo).toBe(5);
    t.act("raise", 4);
    expect(t.state.bets[1]).toBe(5);
    t.act("raise", 500);
    expect(t.state.bets[2]).toBe(100);
    expect(t.state.allIn[2]).toBe(true);
    expect(t.legal().canRaise).toBe(false);
  });

  it("un tapis trop court ne rouvre pas les enchères", () => {
    const t = live([100, 5, 100]);
    t.act("raise", 3);
    t.act("raise", 5); // tapis : +2, soit exactement la relance minimale
    expect(t.legal().canRaise).toBe(true);
    const short = live([100, 4, 100]);
    short.act("raise", 3);
    short.act("raise", 4); // +1 seulement
    short.act("call");
    expect(short.toAct).toBe(0);
    expect(short.legal().canRaise).toBe(false);
    short.act("call");
    expect(short.state.street).toBe("flop");
  });

  it("rend la mise non suivie et partage les pots annexes", () => {
    const t = live([50, 30, 10], {
      holes: [cards("QsQd"), cards("KsKd"), cards("AsAd")],
      board: parseCards("2c7h9dJs3c"),
    });
    t.act("raise", 50);
    t.act("call");
    t.act("call");
    expect(t.finished).toBe(true);
    expect(t.hand.returned).toEqual([20, 0, 0]);
    expect(t.hand.collected).toEqual([0, 40, 30]);
    expect(t.hand.net).toEqual([-30, 10, 20]);
    expect(t.hand.board).toHaveLength(5);
    expect(buildFrames(t.hand).at(-1)!.kind).toBe("end");
  });

  it("en duel, le bouton paie la petite blinde et parle en premier avant le flop", () => {
    const t = live([100, 100]);
    expect(t.hand.players.map((p) => p.position)).toEqual(["BTN", "BB"]);
    expect(t.toAct).toBe(0);
    t.act("call");
    t.act("check");
    expect(t.toAct).toBe(1);
  });
});

describe("adversaires d'entraînement", () => {
  const play = (mode: "cash6" | "spin" | "sng6", hands: number, styles: VillainProfile[], seed: number) => {
    let session = createSession(mode, "Héros", "standard", seed, "2026-01-01T00:00:00Z");
    session.seats.forEach((seat, i) => (seat.style = styles[i % styles.length]));
    const totals = styles.map(() => emptyCounters());
    const rng = createRng(seed);
    let played = 0;
    let slowest = 0;
    const started = performance.now();
    while (played < hands && !session.finished) {
      const dealt = dealHand(session, seed + played, "2026-01-01T00:00:00Z");
      const seatStyles = dealt.seats.map((seat) => session.seats[seat].style!);
      const memory = new TableMemory(dealt.live.hand, seatStyles);
      let guard = 0;
      while (!dealt.live.finished) {
        if (guard++ > 200) throw new Error("main sans fin");
        const t = performance.now();
        const choice = decide(dealt.live, memory, BOT_STYLES[seatStyles[dealt.live.toAct]], rng);
        slowest = Math.max(slowest, performance.now() - t);
        dealt.live.act(choice.type, choice.to);
      }
      const { hand } = dealt.live;
      expect(hand.net.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 2);
      dealt.seats.forEach((seat, i) => addCounters(totals[seat % styles.length], countersFor(hand, i)));
      const chips = session.seats.reduce((sum, seat) => sum + seat.stack, 0);
      session = settleHand(session, dealt);
      if (mode !== "cash6") expect(session.seats.reduce((sum, seat) => sum + seat.stack, 0)).toBe(chips);
      played++;
    }
    return { totals, session, played, slowest, perHand: (performance.now() - started) / played };
  };

  it("chaque style se voit dans ses statistiques", () => {
    const styles: VillainProfile[] = ["standard", "serre", "large", "agressif", "passif", "standard"];
    const { totals, perHand, slowest } = play("cash6", 200, styles, 11);
    const read = (i: number, id: "vpip" | "pfr" | "threeBet" | "af" | "wtsd" | "cbet" | "foldToCbet") => statById(id).read(totals[i]).value;
    if (process.env.VERBOSE) {
      console.log(`${perHand.toFixed(0)} ms par main, décision la plus lente ${slowest.toFixed(0)} ms`);
      styles.forEach((style, i) =>
        console.log(style.padEnd(9), (["vpip", "pfr", "threeBet", "af", "wtsd", "cbet", "foldToCbet"] as const).map((id) => `${id} ${read(i, id).toFixed(1)}`).join("  ")),
      );
    }
    expect(read(0, "vpip")).toBeGreaterThan(17);
    expect(read(0, "vpip")).toBeLessThan(36);
    expect(read(1, "vpip")).toBeLessThan(read(0, "vpip"));
    expect(read(2, "vpip")).toBeGreaterThan(read(0, "vpip"));
    expect(read(2, "pfr")).toBeLessThan(read(2, "vpip") - 8);
    expect(read(3, "af")).toBeGreaterThan(read(4, "af"));
  }, 120_000);

  it("une partie à élimination va jusqu'au bout", () => {
    for (const seed of [3, 4]) {
      const { session } = play("spin", 400, ["standard", "large", "agressif"], seed);
      expect(session.finished).toBe(true);
      expect(session.seats[0].place).toBeGreaterThanOrEqual(1);
    }
    const { session } = play("sng6", 600, ["standard"], 5);
    expect(session.finished).toBe(true);
  }, 120_000);
});
