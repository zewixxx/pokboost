/** Petits sons fabriqués à la volée (aucun fichier à charger) et vibrations, seulement si le joueur les a activés. */
import { settings } from "../data/settings";

/** Une note : hauteur de départ et d'arrivée en hertz, départ et durée en secondes. `rustle` : souffle filtré, comme une carte qui glisse. */
interface Note {
  from: number;
  to?: number;
  at?: number;
  last: number;
  volume: number;
  shape?: OscillatorType | "rustle";
}

const chip = (at: number, pitch = 1): Note[] => [
  { from: 2900 * pitch, at, last: 0.05, volume: 0.05, shape: "triangle" },
  { from: 4300 * pitch, at: at + 0.012, last: 0.035, volume: 0.03, shape: "sine" },
];
const card = (at: number): Note => ({ from: 3600, to: 1500, at, last: 0.085, volume: 0.16, shape: "rustle" });

const SOUNDS = {
  deal: [card(0), card(0.09)],
  card: [card(0)],
  fold: [{ from: 1300, to: 500, last: 0.13, volume: 0.13, shape: "rustle" }],
  /** Deux coups sur la table. */
  check: [{ from: 190, to: 110, last: 0.06, volume: 0.24 }, { from: 175, to: 105, at: 0.1, last: 0.06, volume: 0.2 }],
  call: [...chip(0), ...chip(0.05, 0.92)],
  raise: [...chip(0), ...chip(0.045, 1.06), ...chip(0.09, 1.14)],
  allin: [{ from: 130, to: 620, last: 0.42, volume: 0.07, shape: "sawtooth" }, ...chip(0.12), ...chip(0.18, 1.08), ...chip(0.24, 1.16)],
  turn: [{ from: 784, last: 0.16, volume: 0.05 }],
  win: [{ from: 523, last: 0.22, volume: 0.08, shape: "triangle" }, { from: 659, at: 0.08, last: 0.22, volume: 0.08, shape: "triangle" }, { from: 880, at: 0.16, last: 0.36, volume: 0.08, shape: "triangle" }],
  lose: [{ from: 262, to: 208, last: 0.26, volume: 0.07, shape: "triangle" }],
  right: [{ from: 659, last: 0.1, volume: 0.07, shape: "triangle" }, { from: 988, at: 0.075, last: 0.2, volume: 0.07, shape: "triangle" }],
  wrong: [{ from: 220, to: 165, last: 0.2, volume: 0.09, shape: "triangle" }],
} satisfies Record<string, Note[]>;

export type Sound = keyof typeof SOUNDS;

/** Vibrations, en millisecondes : à ton tour, ce que tu décides, la fin du coup. */
const BUZZ: Partial<Record<Sound, number | number[]>> = { turn: 14, allin: [12, 40, 26], win: [10, 50, 18], right: 10, wrong: [16, 40, 16] };

let context: AudioContext | null = null;
let breath: AudioBuffer | null = null;

function sing(audio: AudioContext, { from, to = from, at = 0, last, volume, shape = "sine" }: Note): void {
  const start = audio.currentTime + 0.01 + at;
  const level = audio.createGain();
  level.gain.setValueAtTime(0, start);
  level.gain.linearRampToValueAtTime(volume, start + 0.006);
  level.gain.exponentialRampToValueAtTime(0.0001, start + last);
  level.connect(audio.destination);
  if (shape === "rustle") {
    if (!breath) {
      breath = audio.createBuffer(1, audio.sampleRate * 0.3, audio.sampleRate);
      const data = breath.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    source.buffer = breath;
    filter.type = "bandpass";
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + last);
    source.connect(filter).connect(level);
    source.start(start);
    source.stop(start + last);
    return;
  }
  const voice = audio.createOscillator();
  voice.type = shape;
  voice.frequency.setValueAtTime(from, start);
  voice.frequency.exponentialRampToValueAtTime(to, start + last);
  voice.connect(level);
  voice.start(start);
  voice.stop(start + last);
}

/** Joue un son. Sans effet si les sons sont coupés, ou si le navigateur ne sait pas faire. */
export function play(sound: Sound): void {
  if (!settings.get().sounds) return;
  const buzz = BUZZ[sound];
  if (buzz && typeof navigator.vibrate === "function") navigator.vibrate(buzz);
  if (typeof AudioContext === "undefined") return;
  context ??= new AudioContext();
  // Le navigateur attend un premier geste avant d'ouvrir le son.
  if (context.state === "suspended") void context.resume();
  for (const note of SOUNDS[sound]) sing(context, note);
}
