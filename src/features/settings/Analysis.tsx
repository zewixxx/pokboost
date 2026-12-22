import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { VILLAIN_PROFILES, type VillainProfile } from "../../core/analysis/model";
import type { AnalysisPower } from "../../core/analysis/postflop";
import { analyst, pauseAnalysis, startAnalysis, workerCount } from "../../data/analyst";
import { forgetAnalyses, needsAnalysis, useLibrary } from "../../data/library";
import { updateSettings, useSettings, type Settings } from "../../data/settings";
import { useStore } from "../../data/store";
import { Button, LinkButton } from "../../ui/Button";
import { Confirm } from "../../ui/Dialog";
import { Segmented, SelectField, Switch } from "../../ui/Fields";
import { fmt, plural } from "../../ui/format";
import { Card, Progress } from "../../ui/Layout";

const POWER: Record<AnalysisPower, { label: string; hint: string }> = {
  rapide: { label: "Rapide", hint: "Le solveur ne traite que la river ; la turn et le flop sont estimés." },
  normale: { label: "Normale", hint: "Le solveur traite la turn et la river ; le flop est estimé. Le bon équilibre pour un usage régulier." },
  approfondie: { label: "Approfondie", hint: "Davantage de tailles de mise et une solution plus fine à la turn et à la river. Compte plusieurs fois plus de temps." },
};
const EFFORT: Record<Settings["effort"], string> = { discret: "Discret", equilibre: "Équilibré", maximum: "Maximum" };

const OPTIONS = <K extends string>(labels: Record<K, string>) => (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));

export function AnalysisSettings() {
  const settings = useSettings();
  const running = useStore(analyst);
  const total = useLibrary((state) => state.rows.length);
  const library = useLibrary();
  const waiting = library.rows.filter((row) => needsAnalysis(library, row)).length;
  const [asking, setAsking] = useState(false);

  return (
    <>
      <Card title="Analyse des mains" note="Elle tourne en arrière-plan, sur ton appareil.">
        <Switch label="Analyser dès qu'un import se termine" checked={settings.autoAnalyze} onChange={(autoAnalyze) => updateSettings({ autoAnalyze })} />
        <div className="picker__line">
          <span className="picker__title">Précision</span>
          <Segmented label="Précision" value={settings.precision} options={OPTIONS({ rapide: POWER.rapide.label, normale: POWER.normale.label, approfondie: POWER.approfondie.label })} onChange={(precision: AnalysisPower) => updateSettings({ precision })} />
          <p className="small muted">{POWER[settings.precision].hint}</p>
        </div>
        <div className="picker__line">
          <span className="picker__title">Part du processeur</span>
          <Segmented label="Part du processeur" value={settings.effort} options={OPTIONS(EFFORT)} onChange={(effort: Settings["effort"]) => updateSettings({ effort })} />
          <p className="small muted">{plural(workerCount(), "cœur utilisé", "cœurs utilisés")} pendant l'analyse.</p>
        </div>
        <SelectField
          label="Adversaire supposé"
          value={settings.profile}
          options={(Object.keys(VILLAIN_PROFILES) as VillainProfile[]).map((value) => ({ value, label: VILLAIN_PROFILES[value].label }))}
          hint={VILLAIN_PROFILES[settings.profile].description}
          onChange={(profile: VillainProfile) => updateSettings({ profile })}
        />
        {running.running ? (
          <div className="stack" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
            <Progress value={running.done} max={running.total} label="Mains analysées" />
            <div className="row row--between">
              <span className="small muted num">
                {fmt(running.done, 0)} / {plural(running.total, "main")}
              </span>
              <Button size="sm" onClick={() => void pauseAnalysis()}>
                Mettre en pause
              </Button>
            </div>
          </div>
        ) : (
          total > 0 && (
            <div className="row">
              {waiting > 0 && (
                <Button variant="primary" onClick={() => void startAnalysis()}>
                  Analyser {plural(waiting, "main")}
                </Button>
              )}
              <Button icon={RefreshCw} onClick={() => setAsking(true)}>
                Tout réanalyser
              </Button>
            </div>
          )
        )}
        <p className="small muted">Un changement de précision ou d'adversaire vaut pour les prochaines analyses. Pour l'appliquer aux anciennes, réanalyse tout.</p>
      </Card>
      <Card title="Table d'entraînement">
        <Switch label="Commentaire après chaque décision" hint="Dit tout de suite si le choix était bon, et pourquoi." checked={settings.coach} onChange={(coach) => updateSettings({ coach })} />
        <Switch label="Afficher les cotes du pot" checked={settings.showOdds} onChange={(showOdds) => updateSettings({ showOdds })} />
        <div>
          <LinkButton size="sm" to="jouer">
            Aller à la table
          </LinkButton>
        </div>
      </Card>
      {asking && (
        <Confirm
          title="Réanalyser toutes les mains ?"
          confirm="Tout réanalyser"
          onClose={() => setAsking(false)}
          onConfirm={() => {
            void pauseAnalysis()
              .then(() => forgetAnalyses())
              .then(() => startAnalysis());
          }}
        >
          <p>Les verdicts actuels de {plural(total, "main")} seront effacés, puis refaits avec les réglages choisis. Notes et marque-pages ne bougent pas.</p>
        </Confirm>
      )}
    </>
  );
}
