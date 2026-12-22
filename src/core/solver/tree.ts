/** Arbre de mises d'un coup en tête-à-tête, à partir du turn ou de la river. */

export interface StreetSizes {
  /** Tailles de mise, en fraction du pot (0,5 = demi-pot). */
  bets: number[];
  /** Tailles de relance, en fraction du pot une fois la mise payée. */
  raises: number[];
  /** Ajoute toujours le tapis parmi les options. */
  allIn: boolean;
}

export interface TreeConfig {
  pot: number;
  /** Tapis effectif restant derrière. */
  stack: number;
  /** 4 cartes = turn, 5 = river. */
  boardSize: 4 | 5;
  turn: StreetSizes;
  river: StreetSizes;
  /** Nombre maximal de relances par rue. */
  maxRaises: number;
  /** Une mise qui engage plus de cette part du tapis devient un tapis. */
  allInThreshold?: number;
}

export type SolverActionType = "fold" | "check" | "call" | "bet" | "raise" | "allin";

export interface SolverAction {
  type: SolverActionType;
  /** Total engagé sur la rue après l'action. */
  to: number;
  /** Taille en part du pot (mises et relances). */
  potShare?: number;
}

export interface ActionNode {
  kind: "action";
  id: number;
  player: 0 | 1;
  street: "turn" | "river";
  actions: SolverAction[];
  children: TreeNode[];
  /** Pot au début de la rue et mises de chacun sur la rue. */
  pot: number;
  committed: [number, number];
}
export interface FoldNode {
  kind: "fold";
  winner: 0 | 1;
  /** Jetons mis par chacun depuis le début de l'arbre. */
  invested: [number, number];
}
export interface ShowdownNode {
  kind: "showdown";
  street: "turn" | "river";
  invested: number;
}
export interface ChanceNode {
  kind: "chance";
  child: TreeNode;
}
export type TreeNode = ActionNode | FoldNode | ShowdownNode | ChanceNode;

export interface Tree {
  root: TreeNode;
  /** Nœuds de décision, indexés par `id`. */
  nodes: ActionNode[];
}

const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/**
 * Mise au millième de blinde : deux tailles presque égales n'en font qu'une. Le tapis garde sa valeur exacte ;
 * arrondi, il laisserait une poussière de jetons derrière, et l'arbre continuerait à miser sans fin.
 */
const rounded = (to: number, stack: number): number => (Math.abs(stack - to) < 0.001 ? stack : Math.round(to * 1000) / 1000);

export function buildTree(config: TreeConfig): Tree {
  const nodes: ActionNode[] = [];
  const threshold = config.allInThreshold ?? 0.85;

  const decision = (
    street: "turn" | "river",
    player: 0 | 1,
    /** Investi par chacun avant cette rue (égal des deux côtés). */
    before: number,
    committed: [number, number],
    raises: number,
    checked: boolean,
  ): ActionNode => {
    const node: ActionNode = {
      kind: "action",
      id: nodes.length,
      player,
      street,
      actions: [],
      children: [],
      pot: config.pot + 2 * before,
      committed: [...committed],
    };
    nodes.push(node);
    const opponent = (1 - player) as 0 | 1;
    const stack = config.stack - before;
    const mine = committed[player];
    const theirs = committed[opponent];
    const sizes = config[street];

    const nextStreet = (invested: number): TreeNode => {
      if (street === "river") return { kind: "showdown", street: "river", invested };
      if (same(invested, config.stack)) return { kind: "showdown", street: "turn", invested };
      return { kind: "chance", child: decision("river", 0, invested, [0, 0], 0, false) };
    };
    const add = (action: SolverAction, child: TreeNode) => {
      node.actions.push(action);
      node.children.push(child);
    };
    const wager = (type: "bet" | "raise", to: number, potShare: number) => {
      const commit: [number, number] = [...committed];
      commit[player] = to;
      add(
        { type: same(to, stack) ? "allin" : type, to, potShare },
        decision(street, opponent, before, commit, raises + (type === "raise" ? 1 : 0), false),
      );
    };

    if (same(theirs, mine)) {
      add(
        { type: "check", to: mine },
        checked ? nextStreet(before + mine) : decision(street, opponent, before, committed, raises, true),
      );
      const options = new Map<number, number>();
      for (const share of sizes.bets) {
        const raw = share * node.pot;
        const to = raw >= stack * threshold ? stack : raw;
        if (to > 0) options.set(rounded(to, stack), to / node.pot);
      }
      if (sizes.allIn && stack > 0) options.set(stack, stack / node.pot);
      for (const [to, share] of [...options].sort((a, b) => a[0] - b[0])) wager("bet", to, share);
    } else {
      add(
        { type: "fold", to: mine },
        {
          kind: "fold",
          winner: opponent,
          invested: player === 0 ? [before + mine, before + theirs] : [before + theirs, before + mine],
        },
      );
      add({ type: "call", to: theirs }, nextStreet(before + theirs));
      if (raises < config.maxRaises && theirs < stack - 1e-6) {
        const potAfterCall = node.pot + 2 * theirs;
        const options = new Map<number, number>();
        for (const share of sizes.raises) {
          const raw = theirs + share * potAfterCall;
          // Relance minimale : au moins le double de la mise adverse.
          const legal = Math.max(raw, theirs + Math.max(theirs - mine, 0));
          const to = legal >= stack * threshold ? stack : legal;
          options.set(rounded(to, stack), (to - theirs) / potAfterCall);
        }
        if (sizes.allIn) options.set(stack, (stack - theirs) / potAfterCall);
        for (const [to, share] of [...options].sort((a, b) => a[0] - b[0])) wager("raise", to, share);
      }
    }
    return node;
  };

  const root = decision(config.boardSize === 4 ? "turn" : "river", 0, 0, [0, 0], 0, false);
  return { root, nodes };
}
