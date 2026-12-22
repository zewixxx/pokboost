/** Exercices de calcul : cotes, fréquence de défense, outs, combinaisons, lecture de board, équité. */
import { cardToString, parseCards, type Card } from "../cards";
import { CLASS_NAME, COMBOS_OF_CLASS, COMBO_COUNT, COMBO_HIGH, COMBO_LOW, classIndex, comboIndex } from "../combos";
import { drawsOf, outsOf, describeDraws } from "../draws";
import { classVsRange } from "../equity/matrix";
import { equityHands } from "../equity/multiway";
import { CATEGORY_LABEL, categoryOf, describeScore, evaluate } from "../evaluator";
import { topFraction } from "../range";
import { pick, randomInt, shuffle, type Rng } from "../rng";

export interface ChoiceQuestion {
  kind: "choix";
  topic: MathTopic;
  prompt: string;
  /** Cartes montrées avec la question. */
  hand?: [Card, Card];
  board?: Card[];
  choices: { label: string; cards?: Card[] }[];
  answer: number;
  explanation: string;
}

export interface EstimateQuestion {
  kind: "estimation";
  topic: "equite";
  prompt: string;
  hand: [Card, Card];
  against: { cards?: [Card, Card]; label: string };
  board: Card[];
  /** Équité exacte, de 0 à 100. */
  answer: number;
  explanation: string;
}

export type MathTopic = "cotes" | "defense" | "bluff" | "outs" | "combos" | "lecture" | "gagnant" | "nuts";

export const TOPIC_LABEL: Record<MathTopic | "equite", string> = {
  cotes: "Cotes du pot",
  defense: "Fréquence de défense",
  bluff: "Rentabilité d'un bluff",
  outs: "Outs et tirages",
  combos: "Compter les combinaisons",
  lecture: "Reconnaître sa main",
  gagnant: "Qui gagne ?",
  nuts: "La meilleure main possible",
  equite: "Équité au feeling",
};

const percent = (value: number): string => `${Math.round(value * 100)} %`;

/** Trois mauvaises réponses plausibles autour de la bonne, sans doublon. */
function around(rng: Rng, answer: number, steps: readonly number[], min: number, max: number): number[] {
  const values = new Set<number>([answer]);
  const offsets = shuffle(rng, [...steps, ...steps.map((step) => -step)]);
  for (const offset of offsets) {
    if (values.size === 4) break;
    const value = answer + offset;
    if (value >= min && value <= max) values.add(value);
  }
  return [...values].sort((a, b) => a - b);
}

function numeric(
  rng: Rng,
  topic: MathTopic,
  prompt: string,
  answer: number,
  steps: readonly number[],
  format: (value: number) => string,
  explanation: string,
  extra: Partial<ChoiceQuestion> = {},
  [min, max]: [number, number] = [1, 99],
): ChoiceQuestion {
  const values = around(rng, answer, steps, min, max);
  return {
    kind: "choix",
    topic,
    prompt,
    choices: values.map((value) => ({ label: format(value) })),
    answer: values.indexOf(answer),
    explanation,
    ...extra,
  };
}

const BET_SIZES = [
  { share: 1 / 4, label: "un quart du pot" },
  { share: 1 / 3, label: "un tiers du pot" },
  { share: 1 / 2, label: "la moitié du pot" },
  { share: 2 / 3, label: "deux tiers du pot" },
  { share: 3 / 4, label: "trois quarts du pot" },
  { share: 1, label: "la taille du pot" },
  { share: 1.5, label: "une fois et demie le pot" },
  { share: 2, label: "deux fois le pot" },
];

function potOdds(rng: Rng): ChoiceQuestion {
  const pot = pick(rng, [6, 8, 10, 12, 15, 20, 24, 30, 40, 60]);
  const size = pick(rng, BET_SIZES);
  const bet = Math.max(1, Math.round(pot * size.share));
  const answer = Math.round((bet / (pot + 2 * bet)) * 100);
  return numeric(
    rng,
    "cotes",
    `Il y a ${pot} bb au pot. L'adversaire mise ${bet} bb. De quelle équité as-tu besoin pour payer ?`,
    answer,
    [5, 8, 12, 16],
    (value) => `${value} %`,
    `Tu paies ${bet} pour un pot final de ${pot + 2 * bet} : ${bet} ÷ ${pot + 2 * bet} = ${answer} %.`,
  );
}

function defense(rng: Rng): ChoiceQuestion {
  const size = pick(rng, BET_SIZES);
  const answer = Math.round((1 / (1 + size.share)) * 100);
  return numeric(
    rng,
    "defense",
    `L'adversaire mise ${size.label}. Quelle part de ta range dois-tu défendre pour que ses bluffs ne gagnent rien ?`,
    answer,
    [8, 13, 18, 25],
    (value) => `${value} %`,
    `Fréquence minimale de défense = pot ÷ (pot + mise) = 1 ÷ ${(1 + size.share).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} = ${answer} %.`,
  );
}

function bluff(rng: Rng): ChoiceQuestion {
  const pot = pick(rng, [8, 10, 12, 15, 18, 20, 30, 45]);
  const size = pick(rng, BET_SIZES);
  const bet = Math.max(1, Math.round(pot * size.share));
  const answer = Math.round((bet / (pot + bet)) * 100);
  return numeric(
    rng,
    "bluff",
    `Tu bluffes ${bet} bb dans un pot de ${pot} bb, sans aucune chance à l'abattage. Combien de fois doit-il se coucher pour que tu sois à l'équilibre ?`,
    answer,
    [6, 10, 15, 20],
    (value) => `${value} %`,
    `Tu risques ${bet} pour gagner ${pot} : ${bet} ÷ (${pot} + ${bet}) = ${answer} %. Au-delà, le bluff est rentable.`,
  );
}

const deal = (rng: Rng, count: number): Card[] => shuffle(rng, Array.from({ length: 52 }, (_, card) => card)).slice(0, count);

function outs(rng: Rng): ChoiceQuestion {
  // On tire jusqu'à trouver un vrai tirage, facile à compter.
  for (;;) {
    const cards = deal(rng, 5);
    const hand: [Card, Card] = [cards[0], cards[1]];
    const board = cards.slice(2);
    const draws = drawsOf(hand, board);
    if (categoryOf(evaluate(cards)) !== 0) continue;
    if (!draws.flushDraw && !draws.openEnded && !draws.gutshot) continue;
    // Seuls les outs qui donnent une quinte ou une couleur : la règle qu'on apprend d'abord.
    const list = outsOf(hand, board).filter((card) => categoryOf(evaluate([...cards, card])) >= 4);
    const answer = list.length;
    if (answer < 4 || answer > 15) continue;
    return numeric(
      rng,
      "outs",
      "Combien de cartes te donnent une quinte ou une couleur ?",
      answer,
      [1, 2, 3, 4, 5],
      (value) => `${value} outs`,
      `Tu as un ${describeDraws({ ...draws, overcards: 0 })} : ${answer} cartes. Au flop, ×4 donne environ ${answer * 4 - (answer > 8 ? answer - 8 : 0)} % d'ici la river ; sur une seule carte, ×2 donne environ ${answer * 2} %.`,
      { hand, board },
      [1, 21],
    );
  }
}

function combos(rng: Rng): ChoiceQuestion {
  const rank = pick(rng, ["A", "K", "Q", "J", "T", "9", "8"]);
  const other = pick(rng, ["A", "K", "Q", "J", "T"].filter((r) => r !== rank));
  const high = "AKQJT98".indexOf(rank) < "AKQJT98".indexOf(other) ? rank : other;
  const low = high === rank ? other : rank;
  const variant = randomInt(rng, 4);
  const board = deal(rng, 40).filter((card) => cardToString(card)[0] !== high && cardToString(card)[0] !== low).slice(0, 2);
  const suits = shuffle(rng, ["s", "h", "d", "c"]);
  const name = variant === 0 || variant === 3 ? `${high}${high}` : `${high}${low}`;
  const seen: Card[] = variant === 0 ? [] : variant === 3 || variant === 1 ? parseCards(`${high}${suits[0]}`) : parseCards(`${high}${suits[0]}${low}${suits[1]}`);
  const shown = [...seen, ...board].slice(0, 3);
  const ids = variant === 0 || variant === 3 ? COMBOS_OF_CLASS[classIndex(name)] : [...COMBOS_OF_CLASS[classIndex(`${name}s`)], ...COMBOS_OF_CLASS[classIndex(`${name}o`)]];
  const answer = [...ids].filter((combo) => !shown.includes(COMBO_HIGH[combo]) && !shown.includes(COMBO_LOW[combo])).length;
  const reason =
    variant === 0
      ? `Aucune carte de ce rang n'est visible : une paire a 6 combinaisons.`
      : variant === 3
        ? `Un ${high} est visible, il en reste 3 : 3 × 2 ÷ 2 = 3 combinaisons.`
        : variant === 1
          ? `Il reste 3 ${high} et 4 ${low} : 3 × 4 = 12 combinaisons.`
          : `Il reste 3 ${high} et 3 ${low} : 3 × 3 = 9 combinaisons.`;
  const values = new Set([answer, ...shuffle(rng, [1, 3, 6, 9, 12, 16, 4, 8]).filter((value) => value !== answer).slice(0, 3)]);
  const list = [...values].sort((a, b) => a - b);
  return {
    kind: "choix",
    topic: "combos",
    prompt: `Avec ce flop, combien de combinaisons de ${name} l'adversaire peut-il avoir ?`,
    board: shown,
    choices: list.map((value) => ({ label: String(value) })),
    answer: list.indexOf(answer),
    explanation: reason,
  };
}

function reading(rng: Rng): ChoiceQuestion {
  // Les mains fortes sont rares : on accepte plus souvent celles qui prêtent à confusion.
  let cards = deal(rng, 7);
  for (let i = 0; i < 400 && categoryOf(evaluate(cards)) < 1 + randomInt(rng, 6); i++) cards = deal(rng, 7);
  const score = evaluate(cards);
  const category = categoryOf(score);
  const near = [category - 2, category - 1, category + 1, category + 2, category + 3].filter((c) => c >= 0 && c <= 8);
  const list = [category, ...shuffle(rng, near).slice(0, 3)].sort((a, b) => a - b);
  return {
    kind: "choix",
    topic: "lecture",
    prompt: "Quelle main as-tu ?",
    hand: [cards[0], cards[1]],
    board: cards.slice(2),
    choices: list.map((value) => ({ label: CATEGORY_LABEL[value] })),
    answer: list.indexOf(category),
    explanation: `${describeScore(score)}.`,
  };
}

function winner(rng: Rng): ChoiceQuestion {
  for (;;) {
    const cards = deal(rng, 9);
    const board = cards.slice(4);
    const a: [Card, Card] = [cards[0], cards[1]];
    const b: [Card, Card] = [cards[2], cards[3]];
    const sa = evaluate([...a, ...board]);
    const sb = evaluate([...b, ...board]);
    // On garde les cas instructifs : mêmes catégories, ou mains faites des deux côtés.
    const close = categoryOf(sa) === categoryOf(sb);
    if (!close && (Math.min(categoryOf(sa), categoryOf(sb)) < 1 || rng() < 0.6)) continue;
    const answer = sa > sb ? 0 : sa < sb ? 1 : 2;
    if (answer === 2 && rng() < 0.5) continue;
    return {
      kind: "choix",
      topic: "gagnant",
      prompt: "Qui gagne ce coup ?",
      board,
      choices: [{ label: "Joueur A", cards: a }, { label: "Joueur B", cards: b }, { label: "Partage" }],
      answer,
      explanation: `A : ${describeScore(sa)}. B : ${describeScore(sb)}.${answer === 2 ? " Les cinq meilleures cartes sont les mêmes : le pot est partagé." : ""}`,
    };
  }
}

function nuts(rng: Rng): ChoiceQuestion {
  const board = deal(rng, 5);
  const scored: { combo: number; score: number }[] = [];
  for (let combo = 0; combo < COMBO_COUNT; combo++) {
    const a = COMBO_HIGH[combo];
    const b = COMBO_LOW[combo];
    if (board.includes(a) || board.includes(b)) continue;
    scored.push({ combo, score: evaluate([a, b, ...board]) });
  }
  scored.sort((x, y) => y.score - x.score);
  const best = scored[0];
  // Trois leurres : des mains fortes, mais nettement battues.
  const levels = [...new Set(scored.map((row) => row.score))];
  const decoys = [levels[1], levels[2 + randomInt(rng, 2)], levels[4 + randomInt(rng, 4)]]
    .filter((score) => score !== undefined)
    .map((score) => pick(rng, scored.filter((row) => row.score === score)).combo);
  const all = shuffle(rng, [best.combo, ...decoys]);
  return {
    kind: "choix",
    topic: "nuts",
    prompt: "Laquelle de ces mains est la meilleure possible sur ce board ?",
    board,
    choices: all.map((combo) => ({ label: "", cards: [COMBO_HIGH[combo], COMBO_LOW[combo]] })),
    answer: all.indexOf(best.combo),
    explanation: `${describeScore(best.score)} : aucune main ne la bat ici.`,
  };
}

const MAKERS: Record<MathTopic, (rng: Rng) => ChoiceQuestion> = { cotes: potOdds, defense, bluff, outs, combos, lecture: reading, gagnant: winner, nuts };

export const mathQuestion = (rng: Rng, topics: readonly MathTopic[]): ChoiceQuestion => MAKERS[pick(rng, topics)](rng);

/** « Quelle est ton équité ? » : main contre main, ou main contre une range connue. */
export function equityQuestion(rng: Rng): EstimateQuestion {
  if (rng() < 0.35) {
    const share = pick(rng, [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 1]);
    const cards = deal(rng, 2);
    const hand: [Card, Card] = [Math.max(cards[0], cards[1]), Math.min(cards[0], cards[1])];
    const combo = comboIndex(hand[0], hand[1]);
    let id = 0;
    for (; id < 169; id++) if (COMBOS_OF_CLASS[id].includes(combo)) break;
    const answer = classVsRange(id, topFraction(share)) * 100;
    return {
      kind: "estimation",
      topic: "equite",
      prompt: "Avant le flop, quelle est ton équité ?",
      hand,
      against: { label: share === 1 ? "n'importe quelle main" : `une range de ${percent(share)}` },
      board: [],
      answer,
      explanation: `${CLASS_NAME[id]} a ${answer.toFixed(1).replace(".", ",")} % contre ${share === 1 ? "une main au hasard" : `les ${percent(share)} meilleures mains`}.`,
    };
  }
  for (;;) {
    const street = pick(rng, [0, 3, 3, 4]);
    const cards = deal(rng, 4 + street);
    const hand: [Card, Card] = [cards[0], cards[1]];
    const other: [Card, Card] = [cards[2], cards[3]];
    const board = cards.slice(4);
    const answer = equityHands([hand, other], board).equity[0] * 100;
    // Les coups déjà joués d'avance n'apprennent rien.
    if (answer < 8 || answer > 92) continue;
    if (street === 0 && Math.abs(answer - 50) < 3 && rng() < 0.5) continue;
    return {
      kind: "estimation",
      topic: "equite",
      prompt: street === 0 ? "Tapis avant le flop : quelle est ton équité ?" : street === 3 ? "Tapis au flop : quelle est ton équité ?" : "Tapis à la turn : quelle est ton équité ?",
      hand,
      against: { cards: other, label: "l'adversaire" },
      board,
      answer,
      explanation: `${answer.toFixed(1).replace(".", ",")} % pour toi, ${(100 - answer).toFixed(1).replace(".", ",")} % pour lui.`,
    };
  }
}

/** Points sur 100 : exact à 2 points près = 100, puis la note baisse avec l'écart. */
export const estimateScore = (answer: number, guess: number): number =>
  Math.max(0, Math.round(100 - Math.max(0, Math.abs(answer - guess) - 2) * 6));
