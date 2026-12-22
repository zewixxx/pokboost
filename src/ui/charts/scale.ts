/** Graduations rondes (1, 2, 5 × 10ⁿ) couvrant l'intervalle demandé. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) {
    const pad = Math.abs(max) || 1;
    return niceTicks(min - pad, max + pad, count);
  }
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((candidate) => candidate >= raw) ?? raw;
  const ticks: number[] = [];
  for (let value = Math.floor(min / step) * step; value < max + step * 0.999; value += step) ticks.push(Math.round(value / step) * step);
  return ticks;
}

export const compact = (value: number): string => {
  const size = Math.abs(value);
  const text = size >= 10_000 ? `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value / 1000)}k` : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value);
  return text.replace("-", "−");
};
