/**
 * Calcule l'équité exacte à tapis préflop de chaque classe contre chaque classe (169 × 169)
 * et l'écrit dans src/core/equity/matrix169.generated.ts.
 *
 * Méthode : les 2 598 960 boards sont regroupés par symétrie de couleurs (134 459 cas pondérés) ;
 * pour chacun, les 1 081 mains possibles sont triées puis comparées en une passe.
 * Usage : npx vite-node scripts/gen-equity-matrix.ts   (quelques minutes)
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluateMasks } from "../src/core/evaluator";
import { CLASS_COMBOS, classOf, comboIndex, CLASS_NAME } from "../src/core/combos";

const boards = new Map<number, number>();
const sorted = [0, 0, 0, 0];
for (let a = 0; a < 48; a++)
  for (let b = a + 1; b < 49; b++)
    for (let c = b + 1; c < 50; c++)
      for (let d = c + 1; d < 51; d++)
        for (let e = d + 1; e < 52; e++) {
          sorted[0] = sorted[1] = sorted[2] = sorted[3] = 0;
          sorted[a & 3] |= 1 << (a >> 2);
          sorted[b & 3] |= 1 << (b >> 2);
          sorted[c & 3] |= 1 << (c >> 2);
          sorted[d & 3] |= 1 << (d >> 2);
          sorted[e & 3] |= 1 << (e >> 2);
          sorted.sort((x, y) => y - x);
          const key = ((sorted[0] * 8192 + sorted[1]) * 8192 + sorted[2]) * 8192 + sorted[3];
          boards.set(key, (boards.get(key) ?? 0) + 1);
        }
console.log(`${boards.size} boards distincts`);

const win = new Float64Array(169 * 169);
const tie = new Float64Array(169 * 169);

const score = new Int32Array(1326);
const order = new Float64Array(1081);
const cumulative = new Int32Array(169);
const group = new Int32Array(169);
const comboA = new Uint8Array(1081);
const comboB = new Uint8Array(1081);
const comboClass = new Uint8Array(1081);
const comboGlobal = new Int32Array(1081);

const started = Date.now();
let done = 0;
for (const [key, weight] of boards) {
  const m3 = key % 8192;
  const m2 = Math.floor(key / 8192) % 8192;
  const m1 = Math.floor(key / 67108864) % 8192;
  const m0 = Math.floor(key / 549755813888);
  const board = [m0, m1, m2, m3];
  const live: number[] = [];
  for (let card = 0; card < 52; card++) if (!(board[card & 3] & (1 << (card >> 2)))) live.push(card);

  score.fill(-1);
  let n = 0;
  for (let i = 1; i < 47; i++) {
    for (let j = 0; j < i; j++) {
      const x = live[i];
      const y = live[j];
      const s = [m0, m1, m2, m3];
      s[x & 3] |= 1 << (x >> 2);
      s[y & 3] |= 1 << (y >> 2);
      const value = evaluateMasks(s[0], s[1], s[2], s[3]);
      const global = comboIndex(x, y);
      score[global] = value;
      comboA[n] = x;
      comboB[n] = y;
      comboClass[n] = classOf(x, y);
      comboGlobal[n] = global;
      order[n] = value * 2048 + n;
      n++;
    }
  }
  order.sort();

  cumulative.fill(0);
  let start = 0;
  while (start < n) {
    const value = Math.floor(order[start] / 2048);
    let end = start + 1;
    while (end < n && Math.floor(order[end] / 2048) === value) end++;
    for (let k = start; k < end; k++) group[comboClass[order[k] % 2048]]++;

    for (let k = start; k < end; k++) {
      const local = order[k] % 2048;
      const base = comboClass[local] * 169;
      for (let b = 0; b < 169; b++) {
        win[base + b] += weight * cumulative[b];
        tie[base + b] += weight * group[b];
      }
      // Les mains qui partagent une carte sont impossibles en même temps : on les retire.
      const x = comboA[local];
      const y = comboB[local];
      for (let i = 0; i < 47; i++) {
        const card = live[i];
        if (card === x || card === y) continue;
        const first = comboIndex(x, card);
        const second = comboIndex(y, card);
        if (score[first] < value) win[base + classOf(x, card)] -= weight;
        else if (score[first] === value) tie[base + classOf(x, card)] -= weight;
        if (score[second] < value) win[base + classOf(y, card)] -= weight;
        else if (score[second] === value) tie[base + classOf(y, card)] -= weight;
      }
      tie[base + comboClass[local]] -= weight;
    }

    for (let k = start; k < end; k++) {
      const id = comboClass[order[k] % 2048];
      cumulative[id]++;
      group[id] = 0;
    }
    start = end;
  }

  if (++done % 10000 === 0)
    console.log(`${done} / ${boards.size} — ${((Date.now() - started) / 1000).toFixed(0)} s`);
}

// Nombre de boards possibles une fois quatre cartes connues : C(48, 5).
const BOARDS_PER_DEAL = 1712304;
const equity = new Float64Array(169 * 169);
const half = new Uint16Array((169 * 170) / 2);
let cursor = 0;
for (let a = 0; a < 169; a++) {
  for (let b = 0; b < 169; b++) {
    const losses = win[b * 169 + a];
    const total = win[a * 169 + b] + tie[a * 169 + b] + losses;
    if (total % BOARDS_PER_DEAL !== 0) throw new Error(`Total incohérent pour ${CLASS_NAME[a]} / ${CLASS_NAME[b]}`);
    equity[a * 169 + b] = (win[a * 169 + b] + tie[a * 169 + b] / 2) / total;
  }
}
for (let a = 0; a < 169; a++)
  for (let b = a; b < 169; b++) half[cursor++] = Math.round(equity[a * 169 + b] * 65535);

const base64 = Buffer.from(half.buffer).toString("base64");
const lines = base64.match(/.{1,120}/g) ?? [];
writeFileSync(
  resolve(process.cwd(), "src/core/equity/matrix169.generated.ts"),
  `// Fichier généré par scripts/gen-equity-matrix.ts — ne pas modifier à la main.\n` +
    `// Triangle supérieur (diagonale comprise) des équités exactes 169 × 169, en entiers 16 bits, base64.\n` +
    `export const EQUITY_MATRIX_BASE64 =\n  "${lines.join('" +\n  "')}";\n`,
);

const show = (a: string, b: string) => {
  const i = CLASS_NAME.indexOf(a);
  const j = CLASS_NAME.indexOf(b);
  console.log(`${a} vs ${b} : ${(equity[i * 169 + j] * 100).toFixed(3)} %`);
};
show("AA", "KK");
show("AKs", "QQ");
show("AKo", "QQ");
show("22", "AKo");
show("AA", "AA");
show("72o", "AA");
let aces = 0;
let weightSum = 0;
for (let b = 0; b < 169; b++) {
  aces += equity[b] * CLASS_COMBOS[b];
  weightSum += CLASS_COMBOS[b];
}
console.log(`AA contre une main au hasard (approx.) : ${((aces / weightSum) * 100).toFixed(2)} %`);
console.log(`Terminé en ${((Date.now() - started) / 1000).toFixed(0)} s`);
