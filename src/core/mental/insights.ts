/** Ce que le journal révèle : déclencheurs, effet de la fatigue et de la durée. Rien n'est affirmé sans assez de sessions. */
export interface MentalSession {
  startedAt: string;
  endedAt: string | null;
  energy: number;
  grade: "A" | "B" | "C" | null;
  /** 0 = aucun tilt, 3 = perte de contrôle. */
  tilt: number;
  triggers: readonly string[];
}

export interface MentalInsights {
  sessions: number;
  /** Part de sessions notées A. */
  best: number;
  /** Part de sessions avec un tilt net (2 ou 3). */
  tilted: number;
  triggers: { name: string; count: number }[];
  /** Constats prêts à lire. */
  findings: string[];
}

const SCORE = { A: 2, B: 1, C: 0 } as const;
/** Minimum de sessions de chaque côté pour oser comparer. */
const ENOUGH = 3;

const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
export const minutesOf = (session: Pick<MentalSession, "startedAt" | "endedAt">): number =>
  session.endedAt ? Math.max(0, (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60_000) : 0;

export function mentalInsights(all: readonly MentalSession[]): MentalInsights {
  const done = all.filter((session): session is MentalSession & { grade: "A" | "B" | "C" } => session.endedAt !== null && session.grade !== null);
  const counts = new Map<string, number>();
  for (const session of done) for (const trigger of session.triggers) counts.set(trigger, (counts.get(trigger) ?? 0) + 1);
  const triggers = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  const findings: string[] = [];

  const score = (list: typeof done) => average(list.map((session) => SCORE[session.grade]));
  const tired = done.filter((session) => session.energy <= 2);
  const fresh = done.filter((session) => session.energy >= 4);
  if (tired.length >= ENOUGH && fresh.length >= ENOUGH && score(fresh) - score(tired) >= 0.4)
    findings.push(`Fatigué, tu joues nettement moins bien : ${tired.filter((session) => session.grade === "C").length} sessions sur ${tired.length} notées C. Remplace-les par vingt minutes de travail.`);

  const long = done.filter((session) => minutesOf(session) >= 120);
  const short = done.filter((session) => minutesOf(session) > 0 && minutesOf(session) < 120);
  if (long.length >= ENOUGH && short.length >= ENOUGH) {
    if (score(short) - score(long) >= 0.4) findings.push("Ton niveau baisse après deux heures de jeu. Prévois une vraie pause, ou arrête-toi là.");
    else if (score(long) - score(short) >= 0.4) findings.push("Tu joues mieux dans les sessions longues : échauffe-toi avant les courtes.");
  }

  if (triggers[0] && triggers[0].count >= ENOUGH && triggers[0].count >= done.length * 0.25)
    findings.push(`Ton déclencheur principal : « ${triggers[0].name.toLowerCase()} », ${triggers[0].count} fois. Décide à l'avance de ce que tu feras la prochaine fois.`);

  const recent = done.slice(-5);
  const before = done.slice(-10, -5);
  if (recent.length === 5 && before.length === 5) {
    const change = average(recent.map((session) => session.tilt)) - average(before.map((session) => session.tilt));
    if (change <= -0.5) findings.push("Ton tilt recule : tes cinq dernières sessions sont plus calmes que les précédentes.");
    if (change >= 0.5) findings.push("Ton tilt augmente depuis cinq sessions. Baisse d'une limite ou raccourcis tes sessions le temps de souffler.");
  }

  return {
    sessions: done.length,
    best: done.length ? done.filter((session) => session.grade === "A").length / done.length : 0,
    tilted: done.length ? done.filter((session) => session.tilt >= 2).length / done.length : 0,
    triggers,
    findings,
  };
}
