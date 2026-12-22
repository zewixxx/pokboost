/** Recherche de mots, tolérante : sans accents, sans majuscules, avec ou sans tiret (« 3bet » trouve « 3-bet »). */
export interface Searchable {
  title: string[];
  words: string[];
}

const simplify = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** « check-raise » donne « check », « raise » et « checkraise ». */
const split = (text: string): string[] =>
  simplify(text)
    .split(/[^\p{L}\p{N}-]+/u)
    .flatMap((word) => (word.includes("-") ? [...word.split("-"), word.replaceAll("-", "")] : [word]))
    .filter(Boolean);

export const searchable = (title: string, rest: string): Searchable => ({ title: split(title), words: split(rest) });

/** Chaque mot cherché doit commencer un mot de la fiche. Les titres passent avant les descriptions. */
export function find<T extends Searchable>(items: readonly T[], query: string, limit: number): T[] {
  const wanted = split(query);
  if (wanted.length === 0) return [];
  const starts = (words: readonly string[], word: string) => words.some((candidate) => candidate.startsWith(word));
  const score = (item: T): number => {
    if (!wanted.every((word) => starts(item.title, word) || starts(item.words, word))) return -1;
    const inTitle = wanted.filter((word) => starts(item.title, word)).length;
    const exact = wanted.filter((word) => item.title.includes(word)).length;
    return inTitle * 4 + exact * 2 + (item.title[0]?.startsWith(wanted[0]) ? 1 : 0);
  };
  return items
    .map((item, order) => ({ item, order, score: score(item) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((entry) => entry.item);
}
