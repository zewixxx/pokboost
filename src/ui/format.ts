/** Nombres, montants et dates à la française. Le signe moins est le vrai « − », plus lisible. */
const number = (digits: number, fixed = false) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: fixed ? digits : 0 });
const FORMATS = [number(0), number(1), number(2), number(1, true), number(2, true)];

const minus = (text: string) => text.replace("-", "−");
/** -0 s'affiche « 0 ». */
const clean = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits || 0;

export const fmt = (value: number, digits: 0 | 1 | 2 = 1): string => minus(FORMATS[digits].format(clean(value, digits)));
const signed = (value: number, digits: 0 | 1 | 2) => (clean(value, digits) > 0 ? "+" : "") + fmt(value, digits);

export const bb = (value: number, digits: 0 | 1 | 2 = 1): string => `${fmt(value, digits)} bb`;
export const signedBb = (value: number, digits: 0 | 1 | 2 = 1): string => `${signed(value, digits)} bb`;
export const signedNumber = signed;
/** `value` entre 0 et 100. */
export const pct = (value: number, digits: 0 | 1 = 0): string => `${fmt(value, digits)} %`;
/** `value` entre 0 et 1. */
export const share = (value: number, digits: 0 | 1 = 0): string => pct(value * 100, digits);
export const signedPct = (value: number, digits: 0 | 1 = 0): string => `${signed(value, digits)} %`;

export function money(value: number, currency = "€", digits: 0 | 2 = 2): string {
  const whole = Number.isInteger(clean(value, 2)) || digits === 0;
  return `${whole ? fmt(value, 0) : minus(FORMATS[4].format(clean(value, 2)))} ${currency}`.trim();
}
export const signedMoney = (value: number, currency = "€", digits: 0 | 2 = 2): string =>
  (clean(value, 2) > 0 ? "+" : "") + money(value, currency, digits);

/** Vert pour un gain, rouge pour une perte, neutre à zéro. */
export const gainTone = (value: number): "pos" | "neg" | undefined => (value > 0.005 ? "pos" : value < -0.005 ? "neg" : undefined);

/** Place à l'arrivée : 1er, 2e, 3e… */
export const rank = (place: number): string => `${fmt(place, 0)}${place === 1 ? "er" : "e"}`;

export const plural = (count: number, one: string, many = `${one}s`): string => `${fmt(count, 0)} ${Math.abs(count) >= 2 ? many : one}`;

const DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const DAY_SHORT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const DAY_LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

const valid = (iso: string) => !Number.isNaN(Date.parse(iso));
export const date = (iso: string): string => (valid(iso) ? DAY.format(new Date(iso)) : "Date inconnue");
export const shortDate = (iso: string): string => (valid(iso) ? DAY_SHORT.format(new Date(iso)) : "—");
export const longDate = (iso: string): string => (valid(iso) ? DAY_LONG.format(new Date(iso)) : "Date inconnue");
export const time = (iso: string): string => (valid(iso) ? TIME.format(new Date(iso)) : "—");
export const dateTime = (iso: string): string => (valid(iso) ? `${date(iso)}, ${time(iso)}` : "Date inconnue");

export function duration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  return hours ? `${hours} h${total % 60 ? ` ${String(total % 60).padStart(2, "0")}` : ""}` : `${total} min`;
}

export function fileSize(bytes: number): string {
  const units = ["octets", "Ko", "Mo", "Go"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${fmt(value, value < 10 && unit > 0 ? 1 : 0)} ${units[unit]}`;
}
