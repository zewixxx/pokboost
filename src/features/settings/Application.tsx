/** Version, installation, mises à jour et, sous Windows, assistant local. */
import { useEffect, useState } from "react";
import { Check, Download, RefreshCw, Trash2 } from "lucide-react";
import { ISSUES, RELEASES, REPOSITORY } from "../../app/links";
import { assistant, watchAssistant } from "../../data/assistant";
import { desktop, type AiModelInfo, type UpdateInfo } from "../../data/desktop";
import { reportIncident } from "../../data/incidents";
import { applyUpdate, install, installApp } from "../../data/install";
import { useStore } from "../../data/store";
import { Button, ExternalButton } from "../../ui/Button";
import { Confirm } from "../../ui/Dialog";
import { fmt } from "../../ui/format";
import { Alert, Badge, Card, Progress } from "../../ui/Layout";
import { toast } from "../../ui/toast";

function Updates() {
  const bridge = desktop()!;
  const [state, setState] = useState<UpdateInfo | "recherche" | "echec" | null>(null);
  const check = async () => {
    setState("recherche");
    try {
      setState(await bridge.checkUpdate());
    } catch (error) {
      reportIncident("interface", "Recherche de mise à jour impossible", error);
      setState("echec");
    }
  };
  const info = typeof state === "object" ? state : null;
  return (
    <Card title="Mises à jour" note="Rien ne se télécharge sans ton accord.">
      {info?.newer ? (
        <Alert
          tone="info"
          title={`La version ${info.latest} est disponible`}
          action={
            <Button size="sm" variant="primary" icon={Download} onClick={() => void bridge.openExternal(info.url)}>
              Télécharger
            </Button>
          }
        >
          Installe-la par-dessus l'ancienne : tes mains et tes réglages sont gardés.
        </Alert>
      ) : info ? (
        <Alert tone="pos" title="Tu as la dernière version." live />
      ) : (
        state === "echec" && (
          <Alert tone="warn" title="Impossible de vérifier" live>
            La page des versions ne répond pas. Vérifie ta connexion, puis réessaie.
          </Alert>
        )
      )}
      <div>
        <Button icon={RefreshCw} busy={state === "recherche"} onClick={() => void check()}>
          Chercher une mise à jour
        </Button>
      </div>
    </Card>
  );
}

function Model({ model, active, percent, onRemove }: { model: AiModelInfo; active: boolean; percent: number | null; onRemove: () => void }) {
  const bridge = desktop()!;
  const start = () =>
    void bridge.ai.download(model.id).catch((error: unknown) => {
      reportIncident("interface", `Téléchargement interrompu : ${model.label}`, error);
      toast("Le téléchargement s'est arrêté. La cause est notée dans Diagnostic.", "neg");
    });
  return (
    <li className="issues__item">
      <div className="row row--between">
        <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
          <strong>{model.label}</strong>
          {model.recommended && <Badge tone="info">Conseillé pour ton ordinateur</Badge>}
          {active && (
            <Badge tone="pos" icon={Check}>
              Utilisé
            </Badge>
          )}
        </span>
        {percent !== null ? (
          <Button size="sm" onClick={() => void bridge.ai.cancelDownload()}>
            Annuler
          </Button>
        ) : model.installed ? (
          <Button size="sm" variant="ghost" icon={Trash2} onClick={onRemove}>
            Supprimer
          </Button>
        ) : (
          <Button size="sm" icon={Download} onClick={start}>
            Télécharger ({fmt(model.sizeGb, 1)} Go)
          </Button>
        )}
      </div>
      <p className="small muted">{model.description}</p>
      {percent !== null && <Progress value={percent} max={100} label={`Téléchargement : ${fmt(percent, 0)} %`} />}
    </li>
  );
}

function Assistant() {
  const status = useStore(assistant);
  const [removing, setRemoving] = useState<AiModelInfo | null>(null);
  useEffect(watchAssistant, []);
  return (
    <Card title="Assistant local" note="Facultatif. Il reformule les explications des mains avec d'autres mots, sans connexion et sans rien envoyer.">
      {!status ? (
        <p className="soft">Recherche de l'assistant…</p>
      ) : !status.available ? (
        <Alert title="Indisponible sur cet ordinateur">{status.reason}</Alert>
      ) : (
        <>
          <p className="soft">Les verdicts viennent toujours du moteur de calcul : l'assistant n'y change rien, et une réponse qui invente un chiffre est écartée.</p>
          <ul className="issues">
            {status.models.map((model) => (
              <Model key={model.id} model={model} active={status.active === model.id} percent={status.downloading?.id === model.id ? status.downloading.percent : null} onRemove={() => setRemoving(model)} />
            ))}
          </ul>
        </>
      )}
      {removing && (
        <Confirm title={`Supprimer ${removing.label} ?`} confirm="Supprimer" onClose={() => setRemoving(null)} onConfirm={() => void desktop()!.ai.remove(removing.id)}>
          <p>Cela libère {fmt(removing.sizeGb, 1)} Go. Tu pourras le télécharger à nouveau.</p>
        </Confirm>
      )}
    </Card>
  );
}

function Installation() {
  const state = useStore(install);
  return (
    <Card title="Installer sur cet appareil" note="Une icône, une fenêtre à part, et tout fonctionne sans connexion.">
      {state.update && (
        <Alert
          tone="info"
          title="Une nouvelle version est prête"
          action={
            <Button size="sm" variant="primary" onClick={applyUpdate}>
              Recharger
            </Button>
          }
        >
          Elle est déjà téléchargée. Tes données ne bougent pas.
        </Alert>
      )}
      {state.installed ? (
        <Alert tone="pos" title="L'application est installée." />
      ) : state.ready ? (
        <div>
          <Button variant="primary" icon={Download} onClick={() => void installApp()}>
            Installer Pokboost
          </Button>
        </div>
      ) : (
        <ul className="bullets">
          <li>
            <strong>iPhone, iPad :</strong> dans Safari, bouton Partager, puis « Sur l'écran d'accueil ».
          </li>
          <li>
            <strong>Android :</strong> dans Chrome, menu ⋮, puis « Installer l'application ».
          </li>
          <li>
            <strong>Ordinateur :</strong> dans Chrome ou Edge, icône d'installation à droite de la barre d'adresse.
          </li>
        </ul>
      )}
    </Card>
  );
}

/** Les auteurs des composants libres demandent que leur licence accompagne l'application. */
function Licences() {
  const [text, setText] = useState("");
  const load = async () => {
    if (text) return;
    const answer = await fetch("./licences.txt").catch(() => null);
    setText(answer?.ok ? await answer.text() : "Ce fichier est créé à la publication : il n'existe pas dans la version de développement.");
  };
  return (
    <details className="details" onToggle={() => void load()}>
      <summary>Licences des composants libres</summary>
      <pre className="licences" tabIndex={0}>
        {text}
      </pre>
    </details>
  );
}

export function Application() {
  const bridge = desktop();
  return (
    <>
      <Card title={`Pokboost ${__APP_VERSION__}`} note="Gratuit et sans limite : pas d'abonnement, pas de compte, pas de publicité.">
        <div className="row">
          <ExternalButton url={REPOSITORY}>Code source</ExternalButton>
          <ExternalButton url={ISSUES}>Signaler un problème</ExternalButton>
        </div>
        <Licences />
        <p className="small muted">
          Projet indépendant, sans lien avec les rooms ni avec aucun opérateur de jeu. Leurs noms et marques appartiennent à leurs propriétaires : ils servent seulement à dire quels historiques
          l'application sait lire.
        </p>
      </Card>
      {bridge ? (
        <>
          <Updates />
          <Assistant />
        </>
      ) : (
        <>
          <Installation />
          <Card title="Version Windows" note="La même application, avec quatre choses en plus.">
            <ul className="bullets">
              <li>Elle trouve toute seule les historiques de tes logiciels de poker.</li>
              <li>Elle essaie d'ouvrir les exports Winamax reçus par e-mail.</li>
              <li>Elle range tes tables sur l'écran, avec un petit programme à part.</li>
              <li>Elle peut reformuler les explications avec un assistant installé sur l'ordinateur.</li>
            </ul>
            <div>
              <ExternalButton url={RELEASES} icon={Download}>
                Télécharger pour Windows
              </ExternalButton>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
