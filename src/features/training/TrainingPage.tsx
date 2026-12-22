import { Repeat, RotateCcw } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { CHARTS } from "../../core/preflop/charts";
import { countMistakes, type MistakeCount } from "../../core/training/mistakes";
import { useTraining } from "../../data/personal";
import { useMistakes } from "../../data/scope";
import { LinkButton } from "../../ui/Button";
import { plural, share } from "../../ui/format";
import { Alert, Badge, Tile } from "../../ui/Layout";
import { dueReviews } from "../home/programme";
import { DRILLS, drillById, drillScore, REPLAY, REVIEW, type DrillInfo } from "./drills";
import { EquityDrill } from "./EquityDrill";
import { MathDrill } from "./MathDrill";
import { MistakeDrill } from "./MistakeDrill";
import { PaintDrill } from "./PaintDrill";
import { PreflopDrill, ReviewDrill } from "./PreflopDrill";
import { PushDrill } from "./PushDrill";
import { RiverDrill } from "./RiverDrill";

const GROUPS: DrillInfo["group"][] = ["Avant le flop", "Calculer vite", "Décider après le flop"];

export default function TrainingPage({ route }: PageRoute) {
  const id = route.segments[1];
  const drill = id ? drillById(id) : undefined;
  const only = CHARTS.find((chart) => chart.id === route.query.get("tableau"));
  if (id === REVIEW.id) return <ReviewDrill />;
  if (id === REPLAY.id) {
    const leak = route.query.get("fuite");
    return <MistakeDrill key={leak ?? "toutes"} leakId={leak} />;
  }
  switch (drill?.id) {
    case undefined:
      return <Hub />;
    case "preflop":
      return <PreflopDrill key={only?.id} only={only} />;
    case "tapis":
      return <PushDrill />;
    case "repeindre":
      return <PaintDrill key={only?.id} only={only} />;
    case "equite":
      return <EquityDrill />;
    case "river":
      return <RiverDrill />;
    default:
      return <MathDrill key={drill!.id} drill={drill!} />;
  }
}

/** Au-delà, le compte exact décourage sans rien apprendre. */
const MANY = 100;

function waitingText({ due, fresh }: MistakeCount): string {
  if (!due && !fresh) return "Elles reviendront d'elles-mêmes au bon moment.";
  const parts = [
    due > 0 && `${plural(due, "erreur")} à revoir`,
    fresh > 0 && (fresh > MANY ? `plus de ${MANY} décisions ratées, les plus coûteuses d'abord` : `${plural(fresh, "décision ratée", "décisions ratées")} dans tes mains`),
  ].filter(Boolean);
  return `${parts.join(" et ").replace(/^./, (letter) => letter.toUpperCase())}. La situation exacte, sans la réponse.`;
}

function Hub() {
  const memory = useTraining();
  const due = dueReviews(memory, Date.now());
  const mistakes = countMistakes(useMistakes(), Date.now());
  const toReplay = mistakes.due + mistakes.fresh;
  return (
    <Page title="Entraînement" lead="Des séries de dix questions, corrigées tout de suite. Réponds à la souris ou avec les touches 1, 2, 3 ; Entrée passe à la suite.">
      {mistakes.total > 0 && (
        <Alert
          tone={toReplay ? "info" : "pos"}
          title={toReplay ? REPLAY.title : "Tes erreurs sont à jour"}
          action={
            toReplay > 0 && (
              <LinkButton to="entrainement/erreurs" size="sm" variant="primary" icon={Repeat}>
                Rejouer
              </LinkButton>
            )
          }
        >
          {waitingText(mistakes)}
          {mistakes.learned > 0 && ` Acquises : ${mistakes.learned} sur ${mistakes.total}.`}
        </Alert>
      )}
      <Alert tone={due ? "warn" : "info"} title={due ? `${plural(due, "question")} à revoir` : "Révision à jour"} action={due > 0 && <LinkButton to="entrainement/revision" size="sm" variant="primary" icon={RotateCcw}>Réviser</LinkButton>}>
        {due ? "Tu les avais ratées : c'est le bon moment pour les retenir." : "Les questions ratées reviennent ici au bon moment."}
      </Alert>
      {GROUPS.map((group) => (
        <section key={group} className="stack" aria-label={group}>
          <h2 className="card__title">{group}</h2>
          <div className="grid" style={{ "--min": "290px", "--gap": "var(--s3)" } as React.CSSProperties}>
            {DRILLS.filter((item) => item.group === group).map((item) => {
              const { seen, good } = drillScore(memory, item.topics);
              const ratio = seen ? good / seen : 0;
              return (
                <Tile
                  key={item.id}
                  to={`entrainement/${item.id}`}
                  icon={item.icon}
                  title={item.title}
                  text={item.text}
                  aside={seen >= 5 && <Badge tone={ratio >= 0.8 ? "pos" : ratio >= 0.6 ? "neutral" : "warn"} title={`${good} bonnes réponses sur ${seen}`}>{share(ratio)}</Badge>}
                />
              );
            })}
          </div>
        </section>
      ))}
    </Page>
  );
}
