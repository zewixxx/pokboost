import { useMemo } from "react";
import { BookOpen, Dumbbell, Layers, Repeat, Target, TrendingDown, TrendingUp, Wrench } from "lucide-react";
import { href } from "../../app/router";
import { findLeaks, type Leak, type LeakNature, type Trend } from "../../core/analysis/leaks";
import { plans, usePlans } from "../../data/personal";
import { useSources } from "../../data/scope";
import { Button, LinkButton } from "../../ui/Button";
import { date, fmt, plural, share, signedBb } from "../../ui/format";
import { Badge, Card, Empty, Progress } from "../../ui/Layout";
import type { Scope } from "./scope";

const NATURE: Record<LeakNature, { label: string; tone: "neg" | "warn" | "neutral"; help: string }> = {
  structurelle: { label: "Structurelle", tone: "neg", help: "Elle revient souvent, dans plusieurs sessions : c'est une habitude." },
  "a-confirmer": { label: "À confirmer", tone: "warn", help: "Elle s'est répétée, mais il faut plus de mains pour en être sûr." },
  ponctuelle: { label: "Ponctuelle", tone: "neutral", help: "Quelques cas isolés : pas de conclusion à en tirer." },
};

const TREND: Record<Trend, { label: string; tone: "pos" | "neg" | "neutral" } | null> = {
  progres: { label: "En progrès", tone: "pos" },
  recul: { label: "En recul", tone: "neg" },
  stable: { label: "Stable", tone: "neutral" },
  inconnue: null,
};

function Plan({ leak, replay }: { leak: Leak; replay: boolean }) {
  const plan = usePlans()[leak.id];
  const start = () => plans.set((all) => ({ ...all, [leak.id]: { startedAt: new Date().toISOString(), steps: leak.plan.steps.map(() => false), rate: leak.rate } }));
  const stop = () =>
    plans.set((all) => {
      const { [leak.id]: _, ...rest } = all;
      return rest;
    });
  const again = replay && (
    <LinkButton icon={Repeat} size={plan ? "sm" : undefined} to={`entrainement/erreurs?fuite=${leak.id}`}>
      Rejouer {leak.count > 1 ? `ces ${leak.count} erreurs` : "cette erreur"}
    </LinkButton>
  );
  if (!plan)
    return (
      <div className="row">
        <Button icon={Target} variant="primary" onClick={start}>
          Travailler cette fuite
        </Button>
        {again}
        <LinkButton icon={BookOpen} variant="ghost" to={`cours/${leak.plan.lesson.id}`}>
          {leak.plan.lesson.label}
        </LinkButton>
      </div>
    );
  const done = plan.steps.filter(Boolean).length;
  const toggle = (index: number) => plans.set((all) => ({ ...all, [leak.id]: { ...plan, steps: plan.steps.map((value, i) => (i === index ? !value : value)) } }));
  return (
    <div className="plan">
      <div className="row row--between">
        <strong>Plan de travail</strong>
        <span className="small muted">Commencé le {date(plan.startedAt)}</span>
      </div>
      <Progress value={done} max={plan.steps.length} label="Avancement du plan" />
      <ul className="plan__steps">
        {leak.plan.steps.map((step, i) => (
          <li key={i}>
            <label className="check">
              <input type="checkbox" checked={plan.steps[i] ?? false} onChange={() => toggle(i)} />
              <span>{step}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="small soft">
        Taux d'erreur au départ : {share(plan.rate)}. Aujourd'hui : {share(leak.rate)}.
      </p>
      <div className="row">
        {again}
        <LinkButton size="sm" icon={BookOpen} to={`cours/${leak.plan.lesson.id}`}>
          Leçon
        </LinkButton>
        <LinkButton size="sm" icon={Dumbbell} to={`entrainement/${leak.plan.drill.id}`}>
          {leak.plan.drill.label}
        </LinkButton>
        <Button size="sm" variant="ghost" onClick={stop}>
          Arrêter ce plan
        </Button>
      </div>
    </div>
  );
}

function LeakCard({ leak, rank, scope, replay }: { leak: Leak; rank: number; scope: Scope; replay: boolean }) {
  const nature = NATURE[leak.nature];
  const trend = TREND[leak.trend];
  return (
    <Card>
      <div className="leak">
        <div className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
          <div className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
            <Badge tone={nature.tone} title={nature.help}>
              {nature.label}
            </Badge>
            {trend && (
              <Badge tone={trend.tone} icon={leak.trend === "progres" ? TrendingUp : leak.trend === "recul" ? TrendingDown : undefined}>
                {trend.label}
              </Badge>
            )}
          </div>
          <h2 className="card__title">
            {rank}. {leak.title}
          </h2>
          <p className="soft">{leak.advice}</p>
          <p className="small muted">
            {plural(leak.count, "erreur")} sur {plural(leak.opportunities, "situation comparable", "situations comparables")} ({share(leak.rate)}), dans {plural(leak.sessions, "session")}.{" "}
            {leak.before !== null && leak.after !== null && `Avant : ${share(leak.before)}, récemment : ${share(leak.after)}. `}
            {nature.help}
          </p>
        </div>
        <div className="leak__cost">
          <span className="leak__value num">{signedBb(-leak.cost)}</span>
          <span className="tiny muted">pour 100 mains</span>
          <a className="link small" href={href(`mains?vue=toutes&source=${scope.source}&tri=erreur&fuite=${leak.id}`)}>
            Voir {leak.handIds.length > 1 ? `les ${leak.handIds.length} mains` : "la main"}
          </a>
        </div>
      </div>
      <Plan leak={leak} replay={replay} />
    </Card>
  );
}

export function Leaks({ scope }: { scope: Scope }) {
  // L'exercice tire dans la source montrée par défaut : ailleurs, ses questions ne seraient pas celles-ci.
  const { preferred } = useSources();
  const leaks = useMemo(() => findLeaks(scope.decisions, scope.rows.length), [scope]);
  const active = usePlans();
  // Une fuite en cours de travail reste en tête, même si elle coûte moins qu'une autre.
  const sorted = [...leaks].sort((a, b) => Number(Boolean(active[b.id])) - Number(Boolean(active[a.id])));
  const total = leaks.reduce((sum, leak) => sum + leak.cost, 0);
  if (leaks.length === 0)
    return (
      <Empty icon={Wrench} title="Aucune fuite trouvée" action={<LinkButton to="mains" icon={Layers}>Voir mes mains</LinkButton>}>
        {scope.decisions.length < 50 ? "Il faut une cinquantaine de décisions analysées pour commencer à voir tes habitudes." : "Aucune erreur répétée sur cette sélection. Continue à jouer et reviens ici."}
      </Empty>
    );
  const main = leaks[0];
  return (
    <>
      <p className="lead">
        Tes erreurs coûtent <strong className="num">{fmt(total)} bb pour 100 mains</strong>. À corriger en premier : {main.title.toLowerCase()}. Une seule à la fois.
      </p>
      {sorted.slice(0, 6).map((leak) => (
        <LeakCard key={leak.id} leak={leak} rank={leaks.indexOf(leak) + 1} scope={scope} replay={scope.source === preferred} />
      ))}
      {leaks.length > 6 && (
        <details className="details">
          <summary>{plural(leaks.length - 6, "autre erreur moins coûteuse", "autres erreurs moins coûteuses")}</summary>
          <ul className="plain">
            {sorted.slice(6).map((leak) => (
              <li key={leak.id} className="row row--between small">
                <a className="link" href={href(`mains?vue=toutes&source=${scope.source}&tri=erreur&fuite=${leak.id}`)}>
                  {leak.title}
                </a>
                <span className="num muted">{signedBb(-leak.cost, 2)} pour 100 mains</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
