import { useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCopy, Stethoscope, XCircle } from "lucide-react";
import { runDiagnostic, type Check, type CheckStatus } from "../../data/diagnostic";
import { desktop } from "../../data/desktop";
import { clearIncidents, incidents, reportIncident } from "../../data/incidents";
import { useStore } from "../../data/store";
import { href } from "../../app/router";
import { Button } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { Confirm } from "../../ui/Dialog";
import { dateTime } from "../../ui/format";
import { Badge, Card, Progress } from "../../ui/Layout";
import { toast } from "../../ui/toast";

const ICON: Record<CheckStatus, typeof CheckCircle2> = { ok: CheckCircle2, attention: AlertTriangle, probleme: XCircle };
const WORD: Record<CheckStatus, string> = { ok: "En ordre", attention: "À voir", probleme: "Problème" };
const AREA = { stockage: "Stockage", import: "Import", analyse: "Analyse", calcul: "Calcul", interface: "Écran" } as const;

/** Rapport à coller dans un message d'aide : aucun pseudo, aucune main, aucun montant. */
const reportText = (checks: readonly Check[]) =>
  [
    `Pokboost ${__APP_VERSION__} (${desktop() ? "Windows" : "navigateur"})`,
    navigator.userAgent,
    ...checks.map((check) => `[${WORD[check.status]}] ${check.title}`),
    ...incidents.get().slice(0, 10).map((incident) => `${incident.at} ${AREA[incident.area]} : ${incident.message}${incident.detail ? ` (${incident.detail})` : ""}`),
  ].join("\n");

export function Diagnostic() {
  const history = useStore(incidents);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const [asking, setAsking] = useState<Check | null>(null);

  const run = async () => {
    setPart(0);
    setChecks(await runDiagnostic(setPart));
    setPart(null);
  };
  const apply = async (check: Check) => {
    setFixing(check.id);
    try {
      await check.fix!.run();
      setChecks(await runDiagnostic());
    } catch (error) {
      reportIncident("stockage", `Réparation impossible (${check.title})`, error);
      toast("La réparation a échoué. L'incident est noté plus bas.", "neg");
    } finally {
      setFixing(null);
    }
  };
  const copy = () =>
    void navigator.clipboard.writeText(reportText(checks ?? [])).then(
      () => toast("Rapport copié."),
      () => toast("Copie refusée par le navigateur.", "neg"),
    );
  const problems = checks?.filter((check) => check.status !== "ok").length ?? 0;

  return (
    <>
      <Card title="Vérifier l'application" note="Relit tes données, recalcule ce qui peut l'être et compare. Rien n'est modifié sans ton accord.">
        {part !== null ? (
          <>
            <Progress value={part} label="Contrôle en cours" />
            <p className="small muted" role="status">
              Contrôle en cours…
            </p>
          </>
        ) : (
          <div className="row">
            <Button variant="primary" icon={Stethoscope} onClick={() => void run()}>
              {checks ? "Vérifier à nouveau" : "Lancer le diagnostic"}
            </Button>
            {checks && (
              <Button icon={ClipboardCopy} onClick={copy}>
                Copier le rapport
              </Button>
            )}
          </div>
        )}
        {checks && part === null && (
          <>
            <p role="status" className="strong">
              {problems === 0 ? "Tout est en ordre." : problems === 1 ? "Un point demande ton attention." : `${problems} points demandent ton attention.`}
            </p>
            <ul className="checks">
              {checks.map((check) => {
                const Icon = ICON[check.status];
                return (
                  <li key={check.id} className={cx("checks__item", `checks__item--${check.status}`)}>
                    <Icon size={20} aria-hidden />
                    <div className="grow">
                      <strong>{check.title}</strong> <span className="sr-only">: {WORD[check.status]}</span>
                      <p className="small soft">{check.message}</p>
                      {check.handIds && (
                        <p className="small">
                          {check.handIds.slice(0, 5).map((id, i) => (
                            <span key={id}>
                              {i > 0 && ", "}
                              <a className="link" href={href(`mains/${encodeURIComponent(id)}`)}>
                                main {i + 1}
                              </a>
                            </span>
                          ))}
                          {check.handIds.length > 5 && "…"}
                        </p>
                      )}
                    </div>
                    {check.fix && (
                      <Button size="sm" variant={check.status === "probleme" ? "primary" : "secondary"} busy={fixing === check.id} disabled={fixing !== null} onClick={() => (check.fix!.danger ? setAsking(check) : void apply(check))}>
                        {check.fix.label}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>
      <Card
        title="Incidents notés"
        note="Les problèmes rencontrés par l'application, gardés sur cet appareil."
        action={
          history.length > 0 && (
            <Button size="sm" variant="ghost" onClick={clearIncidents}>
              Vider la liste
            </Button>
          )
        }
      >
        {history.length === 0 ? (
          <p className="soft">Aucun incident.</p>
        ) : (
          <ul className="issues">
            {history.map((incident) => (
              <li key={incident.id} className="issues__item">
                <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
                  <Badge>{AREA[incident.area]}</Badge>
                  <strong>{incident.message}</strong>
                  <span className="small muted">{dateTime(incident.at)}</span>
                </span>
                {incident.detail && <code className="mono tiny muted">{incident.detail}</code>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {asking && (
        <Confirm title={`${asking.fix!.label} ?`} confirm={asking.fix!.label} onClose={() => setAsking(null)} onConfirm={() => void apply(asking)}>
          <p>{asking.message}</p>
          <p>Elles seront effacées de l'application, avec leurs notes. Tes fichiers d'origine ne bougent pas.</p>
        </Confirm>
      )}
    </>
  );
}
