/**
 * Dessine les icônes de l'application, sans dépendance : l'emblème de `src/app/mark.ts` sur une dalle sombre,
 * et celle de Range-tables, le petit programme séparé qui range les tables.
 * Sorties : `build/` pour Windows et son installeur, `public/` pour le site et l'application installée.
 * Usage : npm run icons
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { deflateSync } from "node:zlib";
import { DIAMONDS, diamondPath, FLUX, FLUX_SPAN, spadeOutline, spadePath, type Side } from "../src/app/mark";

const ROOT = join(import.meta.dirname, "..");

/** Pose sa couleur au point (x, y) d'un carré de 64, par-dessus ce qui s'y trouve déjà. */
type Layer = (x: number, y: number, point: Float64Array) => void;
type Stops = readonly (readonly [stop: number, color: string, alpha?: number])[];

/* ── Dessin ─────────────────────────────────────────────────────── */

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const STEPS = 512;

/** Dégradé calculé d'avance : ses teintes de 0 à 1, en rouge, vert, bleu et opacité. */
function gradient(stops: Stops): Float64Array {
  const list = stops.map(([stop, hex, alpha = 1]) => ({ stop, color: [...rgb(hex), alpha] }));
  const table = new Float64Array((STEPS + 1) * 4);
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const next = Math.max(1, list.findIndex(({ stop }) => stop >= t));
    const [a, b] = [list[next - 1], list[next]];
    for (let k = 0; k < 4; k++) table[i * 4 + k] = a.color[k] + ((b.color[k] - a.color[k]) * (t - a.stop)) / (b.stop - a.stop);
  }
  return table;
}

function paint(point: Float64Array, table: Float64Array, t: number, strength = 1): void {
  const i = Math.round(Math.min(1, Math.max(0, t)) * STEPS) * 4;
  const alpha = table[i + 3] * strength;
  for (let k = 0; k < 3; k++) point[k] = table[i + k] * alpha + point[k] * (1 - alpha);
  point[3] = alpha + point[3] * (1 - alpha);
}

const SPADE = spadeOutline();
const inSpade = (x: number, y: number): boolean => {
  if (y < 3 || y > 43.4 || x < 10 || x > 54) return false;
  let inside = false;
  for (let i = 0, j = SPADE.length - 1; i < SPADE.length; j = i++) {
    const [xi, yi] = SPADE[i];
    const [xj, yj] = SPADE[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

const FACES: Record<Side, Float64Array> = { left: gradient(FLUX.left), right: gradient(FLUX.right) };

/** L'emblème avec un ou trois carreaux, réduit par `scale` autour du point (32, `middle`) du dessin. */
const emblem = (scale: number, diamonds: 1 | 3 = 1, middle = 32): Layer => {
  const parts = DIAMONDS.slice(0, diamonds);
  const inDiamond = (x: number, y: number) =>
    parts.some((part) => Math.abs(x - 32) <= part.half * (y < part.middle ? (y - part.top) / (part.middle - part.top) : (part.bottom - y) / (part.bottom - part.middle)));
  return (px, py, point) => {
    const x = (px - 32) / scale + 32;
    const y = (py - middle) / scale + (diamonds === 1 ? 32 : 50);
    if (inDiamond(x, y) || inSpade(x, y)) paint(point, FACES[x < 32 ? "left" : "right"], (y - FLUX_SPAN.from) / (FLUX_SPAN.to - FLUX_SPAN.from));
  };
};

/** Carré aux angles très doux, de la forme des icônes d'aujourd'hui. `inset` : retrait depuis le bord. */
const squircle = (x: number, y: number, inset = 0): boolean => (Math.abs(x - 32) / (32 - inset)) ** 5 + (Math.abs(y - 32) / (32 - inset)) ** 5 <= 1;

const NIGHT: Stops = [[0, "#1c2430"], [0.6, "#0b0e13"], [1, "#140b09"]];
const COLD: Stops = [[0, "#86e9f0", 0.22], [1, "#86e9f0", 0]];
const HOT: Stops = [[0, "#ff5a2a", 0.62], [0.55, "#ff5a2a", 0.14], [1, "#ff5a2a", 0]];
const EDGE: Stops = [[0, "#e2eeff", 0.2], [1, "#e2eeff", 0]];

/** Dalle sombre, éclairée de givre en haut et de braise en bas. `full` : jusqu'aux bords, pour les systèmes qui découpent l'icône. */
const slab = (full: boolean): Layer => {
  const [night, cold, hot, edge] = [NIGHT, COLD, HOT, EDGE].map(gradient);
  return (x, y, point) => {
    if (!full && !squircle(x, y)) return;
    paint(point, night, y / 64);
    paint(point, cold, Math.hypot(x - 32, y) / 38);
    paint(point, hot, Math.hypot(x - 32, y - 64) / 35);
    if (!full && !squircle(x, y, 0.7)) paint(point, edge, y / 64);
  };
};

/** Range-tables : quatre tables ovales vues de dessus, bien rangées, du givre à la braise. */
const mosaic: Layer = (x, y, point) => {
  const across = Math.max(0, Math.abs(Math.abs(x - 32) - 11.4) - 3.4);
  const down = Math.abs(y - 32) - 8.4;
  const distance = Math.hypot(across, down);
  if (distance <= 6.6) paint(point, FACES[x < 32 ? "left" : "right"], (y - 17) / 32, distance > 4.4 ? 1 : 0.62);
};

/** Panneau vertical de l'installeur : la même lumière que la dalle, étirée sur toute la hauteur. */
const PANEL = { width: 164, height: 314 } as const;
const panel: Layer = (() => {
  const [night, cold, hot] = [NIGHT, COLD, HOT].map(gradient);
  const tall = (64 * PANEL.height) / PANEL.width;
  return (x, y, point) => {
    paint(point, night, y / tall);
    paint(point, cold, Math.hypot(x - 32, y) / 62);
    paint(point, hot, Math.hypot(x - 32, y - tall) / 70);
  };
})();

/** Superpose les couches et adoucit les bords : chaque pixel est la moyenne de plusieurs points. La largeur vaut 64 unités. */
function render(width: number, height: number, layers: readonly Layer[]): Buffer {
  const samples = width <= 64 ? 8 : 4;
  const data = Buffer.alloc(width * height * 4);
  const unit = 64 / width;
  const point = new Float64Array(4);
  const sum = new Float64Array(4);
  for (let py = 0; py < height; py++)
    for (let px = 0; px < width; px++) {
      sum.fill(0);
      for (let s = 0; s < samples * samples; s++) {
        point.fill(0);
        const x = (px + ((s % samples) + 0.5) / samples) * unit;
        const y = (py + (Math.floor(s / samples) + 0.5) / samples) * unit;
        for (const layer of layers) layer(x, y, point);
        for (let k = 0; k < 4; k++) sum[k] += point[k];
      }
      const i = (py * width + px) * 4;
      if (sum[3] > 0) for (let k = 0; k < 3; k++) data[i + k] = Math.round(sum[k] / sum[3]);
      data[i + 3] = Math.round((sum[3] / samples ** 2) * 255);
    }
  return data;
}

/** Plus l'icône est petite, plus l'emblème y prend de place. */
const fit = (size: number): number => (size <= 16 ? 1 : size <= 24 ? 0.96 : size <= 32 ? 0.92 : size <= 48 ? 0.86 : size <= 64 ? 0.82 : 0.76);
const app = (size: number): Layer[] => [slab(false), emblem(fit(size))];
const tables = (): Layer[] => [slab(false), mosaic];

/* ── Formats PNG et ICO ─────────────────────────────────────────── */

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, body: Buffer): Buffer {
  const typed = Buffer.concat([Buffer.from(type, "ascii"), body]);
  let crc = 0xffffffff;
  for (const byte of typed) crc = CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  typed.copy(out, 4);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 8);
  return out;
}

function png(size: number, layers: readonly Layer[]): Buffer {
  const pixels = render(size, size, layers);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6], 8);
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/** Image sans transparence, le seul format que l'installeur sait lire. */
function bmp(width: number, height: number, layers: readonly Layer[]): Buffer {
  const pixels = render(width, height, layers);
  const row = Math.ceil((width * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * height);
  out.write("BM", "ascii");
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = 54 + (height - 1 - y) * row + x * 3;
      for (let k = 0; k < 3; k++) out[to + k] = pixels[from + 2 - k];
    }
  return out;
}

function ico(draw: (size: number) => Layer[]): Buffer {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const images = sizes.map((size) => png(size, draw(size)));
  const head = Buffer.alloc(6 + sizes.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  images.forEach((image, i) => {
    const at = 6 + i * 16;
    head[at] = head[at + 1] = sizes[i] % 256;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(image.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += image.length;
  });
  return Buffer.concat([head, ...images]);
}

/* ── Écriture ───────────────────────────────────────────────────── */

const stops = (list: Stops) => list.map(([stop, color, alpha]) => `<stop offset="${stop}" stop-color="${color}"${alpha === undefined ? "" : ` stop-opacity="${alpha}"`}/>`).join("");
const sides: Side[] = ["left", "right"];
const faces = () => sides.map((side) => `<path fill="url(#${side})" d="${spadePath(side)}${diamondPath(DIAMONDS[0], side)}"/>`).join("");
const emblemSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 0 48 64"><defs>${sides.map((side) => `<linearGradient id="${side}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${FLUX_SPAN.from}" y2="${FLUX_SPAN.to}">${stops(FLUX[side])}</linearGradient>`).join("")}</defs>${faces()}</svg>
`;

const shape = "M0 32C0 6.5 6.5 0 32 0S64 6.5 64 32 57.5 64 32 64 0 57.5 0 32Z";
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="n" x1="0" y1="0" x2="0" y2="1">${stops(NIGHT)}</linearGradient>
    <radialGradient id="c" cx=".5" cy="0" r=".6">${stops(COLD)}</radialGradient>
    <radialGradient id="h" cx=".5" cy="1" r=".55">${stops(HOT)}</radialGradient>
    ${sides.map((side) => `<linearGradient id="${side}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${FLUX_SPAN.from}" y2="${FLUX_SPAN.to}">${stops(FLUX[side])}</linearGradient>`).join("\n    ")}
  </defs>
  ${["n", "c", "h"].map((id) => `<path fill="url(#${id})" d="${shape}"/>`).join("\n  ")}
  <g transform="translate(32 32) scale(.9) translate(-32 -32)">
    ${faces()}
  </g>
</svg>
`;

const large = png(512, app(512));
const FILES: Record<string, Buffer | string> = {
  "build/icon.ico": ico(app),
  "build/icon.png": large,
  "build/installerSidebar.bmp": bmp(PANEL.width, PANEL.height, [panel, emblem(0.92, 3, 59)]),
  "build/range-tables.ico": ico(tables),
  "public/favicon.svg": svg,
  // Emblème seul, sans dalle : dos des cartes et filigrane de la table.
  "src/assets/emblem.svg": emblemSvg,
  "public/icons/icon-192.png": png(192, app(192)),
  "public/icons/icon-512.png": large,
  "public/icons/icon-maskable-512.png": png(512, [slab(true), emblem(0.6)]),
  "public/icons/apple-touch-icon.png": png(180, [slab(true), emblem(0.7)]),
};
for (const [file, content] of Object.entries(FILES)) {
  mkdirSync(dirname(join(ROOT, file)), { recursive: true });
  writeFileSync(join(ROOT, file), content);
}
console.log(`${Object.keys(FILES).length} icônes écrites.`);
