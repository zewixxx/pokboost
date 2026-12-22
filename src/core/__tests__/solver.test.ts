import { describe, expect, it } from "vitest";
import { parseCards } from "../cards";
import { comboIndex } from "../combos";
import { parseRange } from "../range";
import { Solver, type SolverInput } from "../solver/solver";
import { buildTree } from "../solver/tree";

const range = (text: string) => parseRange(text).range;
const combo = (text: string) => {
  const [a, b] = parseCards(text);
  return comboIndex(a, b);
};
const sizes = (bets: number[], raises: number[] = [], allIn = false) => ({ bets, raises, allIn });

/** Situation d'école : l'un a les nuts ou rien, l'autre un attrape-bluff. */
const polarized = (bet: number): SolverInput => ({
  board: parseCards("2s7h8hKcKd"),
  boardSize: 5,
  ranges: [range("QsQd"), range("KhKs, 5s4s, 5c4c, 5d4d, 5h4h")],
  pot: 1,
  stack: bet,
  turn: sizes([]),
  river: sizes([bet]),
  maxRaises: 0,
  target: 0.02,
  maxIterations: 4000,
});

describe("arbre de mises", () => {
  it("transforme les grosses mises en tapis et limite les relances", () => {
    const { root } = buildTree({
      pot: 10,
      stack: 12,
      boardSize: 5,
      turn: sizes([0.5]),
      river: sizes([0.5, 1.1], [0.5], true),
      maxRaises: 1,
    });
    if (root.kind !== "action") throw new Error("nœud attendu");
    expect(root.actions.map((a) => [a.type, a.to])).toEqual([
      ["check", 0],
      ["bet", 5],
      ["allin", 12],
    ]);
    const facingBet = root.children[1];
    if (facingBet.kind !== "action") throw new Error("nœud attendu");
    expect(facingBet.actions.map((a) => a.type)).toEqual(["fold", "call", "allin"]);
    const facingShove = facingBet.children[2];
    if (facingShove.kind !== "action") throw new Error("nœud attendu");
    expect(facingShove.actions.map((a) => a.type)).toEqual(["fold", "call"]);
  });
});

describe("tapis à quatre décimales", () => {
  // Un tapis de tournoi tombe rarement juste : 11 906 jetons et des poussières font 11,9062 bb.
  it.each([11.9062, 11.9064, 11.9065, 11.906, 12])("un tapis de %f bb reste entier : aucune poussière à miser ensuite", (stack) => {
    for (const boardSize of [4, 5] as const) {
      const { nodes } = buildTree({ pot: 14.138, stack, boardSize, turn: sizes([0.66], [0.6], true), river: sizes([0.7], [], true), maxRaises: 2 });
      const wagers = nodes.flatMap((node) => node.actions.filter((action) => ["bet", "raise", "allin"].includes(action.type)));
      expect(Math.min(...wagers.map(({ to }) => to))).toBeGreaterThan(1);
      const shoves = nodes.filter(({ street }) => street === (boardSize === 4 ? "turn" : "river")).flatMap((node) => node.actions.filter(({ to }) => to > stack - 0.01 && to <= stack + 0.01));
      expect(shoves.filter(({ type }) => type !== "call").every(({ type, to }) => type === "allin" && to === stack)).toBe(true);
    }
  });
});

describe("solveur river", () => {
  it("retrouve la théorie pour une mise du pot : un bluff pour deux mains de valeur", () => {
    const solver = new Solver(polarized(1));
    solver.run();
    const bettor = solver.inspect([0])!;
    expect(bettor.player).toBe(1);
    const bluffs = ["5s4s", "5c4c", "5d4d", "5h4h"].map((hand) => bettor.strategy[1][combo(hand)]);
    expect(bettor.strategy[1][combo("KhKs")]).toBeGreaterThan(0.97);
    expect(bluffs.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.4);
    expect(bluffs.reduce((a, b) => a + b, 0)).toBeLessThan(0.6);
    // Fréquence minimale de défense face à une mise du pot : 50 %.
    const caller = solver.inspect([0, 1])!;
    expect(caller.actions[1].frequency).toBeGreaterThan(0.42);
    expect(caller.actions[1].frequency).toBeLessThan(0.58);
    expect(caller.ev[0][combo("QsQd")]).toBeCloseTo(0, 3);
  });

  it("face à une demi-mise, il faut défendre deux fois sur trois", () => {
    const solver = new Solver(polarized(0.5));
    solver.run();
    const caller = solver.inspect([0, 1])!;
    expect(caller.actions[1].frequency).toBeGreaterThan(0.58);
    expect(caller.actions[1].frequency).toBeLessThan(0.75);
  });

  it("résout une vraie river avec précision", () => {
    const solver = new Solver({
      board: parseCards("Ts7h2cKd4s"),
      boardSize: 5,
      ranges: [
        range("22-QQ, A2s-AJs, KTs+, QTs+, J9s+, T8s+, 97s+, 86s+, 75s+, 65s, ATo+, KTo+, QJo"),
        range("55+, A2s+, K9s+, Q9s+, J9s+, T9s, 98s, 87s, AJo+, KJo+"),
      ],
      pot: 10,
      stack: 30,
      turn: sizes([]),
      river: sizes([0.33, 0.75], [0.6], true),
      maxRaises: 2,
      target: 0.3,
      maxIterations: 600,
    });
    solver.run();
    expect(solver.exploitability).toBeLessThan(0.5);
    const root = solver.inspect([])!;
    expect(root.actions.reduce((sum, action) => sum + action.frequency, 0)).toBeCloseTo(1, 4);
    expect(root.playerEquity).toBeGreaterThan(0.2);
    expect(root.playerEquity).toBeLessThan(0.8);
    // Les deux joueurs se partagent exactement le pot.
    const [oop, ip] = solver.values();
    expect(oop + ip).toBeCloseTo(10, 3);
    expect(root.playerEv).toBeCloseTo(oop, 2);
  });
});

describe("solveur turn", () => {
  it("résout la turn et ouvre chaque river", () => {
    const started = performance.now();
    const solver = new Solver({
      board: parseCards("Ts7h2cKd"),
      boardSize: 4,
      ranges: [
        range("66-JJ, A9s-AJs, KTs+, QJs, JTs, T9s, 98s, KJo+"),
        range("88+, ATs+, KTs+, QJs, J9s+, AJo+, KQo"),
      ],
      pot: 10,
      stack: 25,
      turn: sizes([0.66], [0.6]),
      river: sizes([0.75], [], true),
      maxRaises: 1,
      target: 1,
      maxIterations: 200,
    });
    solver.run();
    if (process.env.VERBOSE)
      console.log(`turn : ${(performance.now() - started).toFixed(0)} ms, ${solver.iteration} itérations, ${solver.exploitability.toFixed(2)} %, ${solver.megabytes.toFixed(0)} Mo`);
    expect(solver.exploitability).toBeLessThan(1.2);
    const [oop, ip] = solver.values();
    expect(oop + ip).toBeCloseTo(10, 2);
    // La moitié des rivers suffit à retrouver presque la même valeur, deux fois plus vite.
    const half = new Solver({ ...solver.config, halfRivers: true });
    half.run();
    expect(half.values()[0]).toBeCloseTo(oop, 0);
    expect(half.values()[0] + half.values()[1]).toBeGreaterThan(9.9);
    expect(half.values()[0] + half.values()[1]).toBeLessThan(10.1);
    expect(solver.inspect([0, 0])).toBeNull();
    const river = solver.inspect([0, 0], parseCards("4s")[0])!;
    expect(river.street).toBe("river");
    expect(river.board).toHaveLength(5);
  });
});
