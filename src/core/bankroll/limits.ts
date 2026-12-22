/** Règles de capital : à quelle limite jouer, quand monter, quand descendre. */
export type BankrollRule = "prudent" | "normal" | "agressif";

export const RULE_LABEL: Record<BankrollRule, string> = { prudent: "Prudent", normal: "Normal", agressif: "Agressif" };

export interface LimitRule {
  id: "cash" | "sng" | "spin" | "petits" | "grands";
  label: string;
  /** Nombre de caves ou de droits d'entrée à posséder. */
  buyIns: Record<BankrollRule, number>;
  /** Caves ou droits d'entrée proposés par les rooms. */
  stakes: readonly number[];
  /** « NL10 » pour le cash game, « 10 € » ailleurs. */
  cash?: boolean;
}

const ENTRIES = [0.25, 0.5, 1, 2, 3, 5, 10, 20, 30, 50, 100, 200, 300, 500, 1000] as const;

export const LIMITS: readonly LimitRule[] = [
  { id: "cash", label: "Cash game", cash: true, buyIns: { prudent: 50, normal: 30, agressif: 20 }, stakes: [2, 5, 10, 20, 25, 50, 100, 200, 400, 600, 1000, 2000] },
  { id: "sng", label: "Sit & Go", buyIns: { prudent: 100, normal: 60, agressif: 40 }, stakes: ENTRIES },
  { id: "spin", label: "Expresso / Spin", buyIns: { prudent: 200, normal: 130, agressif: 80 }, stakes: ENTRIES },
  { id: "petits", label: "Tournois, moins de 200 joueurs", buyIns: { prudent: 150, normal: 100, agressif: 60 }, stakes: ENTRIES },
  { id: "grands", label: "Tournois, plus de 1 000 joueurs", buyIns: { prudent: 400, normal: 250, agressif: 150 }, stakes: ENTRIES },
];

export interface LimitAdvice {
  rule: LimitRule;
  /** Plus grande cave jouable, ou `null` si le capital ne couvre pas la plus petite. */
  stake: number | null;
  /** Capital sous lequel il faut descendre. */
  floor: number;
  next: number | null;
  /** Capital à partir duquel la limite du dessus devient jouable. */
  climbAt: number | null;
}

export function limitsFor(capital: number, level: BankrollRule): LimitAdvice[] {
  return LIMITS.map((rule) => {
    const needed = rule.buyIns[level];
    // Tolérance d'un centime pour les capitaux issus d'additions décimales.
    const playable = rule.stakes.filter((stake) => stake * needed <= capital + 0.005);
    const stake = playable[playable.length - 1] ?? null;
    const next = rule.stakes[playable.length] ?? null;
    return { rule, stake, floor: stake === null ? 0 : stake * needed, next, climbAt: next === null ? null : next * needed };
  });
}

export interface LedgerLine {
  date: string;
  amount: number;
  session: boolean;
}

export interface Ledger {
  /** Capital après chaque ligne, dans l'ordre des dates. */
  capital: number[];
  /** Résultat cumulé des sessions seules. */
  results: number[];
  total: number;
  profit: number;
  /** Plus grosse baisse du résultat cumulé, du sommet au creux. */
  drop: number;
}

export function ledgerOf(lines: readonly LedgerLine[]): Ledger {
  const capital: number[] = [];
  const results: number[] = [];
  let total = 0;
  let profit = 0;
  let peak = 0;
  let drop = 0;
  for (const line of lines) {
    total += line.amount;
    if (line.session) profit += line.amount;
    peak = Math.max(peak, profit);
    drop = Math.max(drop, peak - profit);
    capital.push(total);
    results.push(profit);
  }
  return { capital, results, total, profit, drop };
}
