/**
 * Dessin de l'emblème, dans un carré de 64 : un pique en forme de flèche, taillé comme une pierre, posé sur un carreau de feu.
 * Tête froide en haut, jeu chaud en bas. Un seul endroit pour le logo, les icônes, le dos des cartes et le Cœur de l'accueil.
 */
type Point = readonly [x: number, y: number];
export type Side = "left" | "right";

/** Moitié gauche du pique : un départ, puis des courbes de Bézier. L'autre moitié est son reflet. */
const TIP: Point = [32, 3];
const CURVES: readonly (readonly [Point, Point, Point])[] = [
  [[29.8, 12.6], [10, 20.6], [10, 33]],
  [[10, 39], [13.6, 43.4], [18.8, 43.4]],
  [[24.6, 43.4], [28.4, 38.4], [32, 28.6]],
];

export interface Diamond {
  top: number;
  middle: number;
  bottom: number;
  half: number;
}

/** Le carreau de feu, puis ceux qui s'allument derrière lui quand le jeu chauffe. */
export const DIAMONDS: readonly Diamond[] = [
  { top: 34.6, middle: 46.6, bottom: 61, half: 7.6 },
  { top: 63.4, middle: 71.8, bottom: 82, half: 5.4 },
  { top: 84, middle: 89.8, bottom: 97, half: 3.8 },
];
/** Hauteur du dessin avec un seul carreau, puis avec les trois. */
export const HEIGHT = { short: 64, long: 100 } as const;

const place = ([x, y]: Point, side: Side): Point => [side === "left" ? x : 64 - x, y];
const write = (points: readonly Point[]) => points.map(([x, y]) => `${+x.toFixed(2)} ${y}`).join(" ");

export const spadePath = (side: Side): string => `M${write([place(TIP, side)])}${CURVES.map((curve) => `C${write(curve.map((point) => place(point, side)))}`).join("")}Z`;

export const diamondPath = ({ top, middle, bottom, half }: Diamond, side: Side): string => `M32 ${top}L${side === "left" ? 32 - half : 32 + half} ${middle}L32 ${bottom}Z`;

/** Contour du pique entier en segments courts, pour les dessins calculés point par point. */
export function spadeOutline(steps = 24): Point[] {
  const half: Point[] = [];
  let from = TIP;
  for (const [a, b, to] of CURVES) {
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const at = (k: 0 | 1) => u ** 3 * from[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t ** 3 * to[k];
      half.push([at(0), at(1)]);
    }
    from = to;
  }
  return [...half, from, ...half.slice(1).reverse().map((point) => place(point, "right"))];
}

/** Teintes de la pointe à la flamme, pour la face éclairée puis pour l'autre. Les mêmes que `--flux-*` dans tokens.css, thème sombre. */
export const FLUX: Record<Side, readonly (readonly [stop: number, color: string])[]> = {
  left: [[0, "#7fe6ee"], [0.3, "#f4fbff"], [0.52, "#ffe3cb"], [0.68, "#ff9c62"], [0.84, "#ff6a33"], [1, "#ff4526"]],
  right: [[0, "#3fb6c4"], [0.3, "#a9cfe0"], [0.52, "#e9a57c"], [0.68, "#e8622a"], [0.84, "#d2421a"], [1, "#b82c10"]],
};
/** Le dégradé va de la pointe du pique au bas du premier carreau ; au-delà, tout est au plus chaud. */
export const FLUX_SPAN = { from: 3, to: 60 } as const;
