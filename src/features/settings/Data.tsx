/** Sauvegarder, restaurer, exporter, effacer : les données appartiennent au joueur. */
import { useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, ShieldCheck, Trash2, Upload } from "lucide-react";
import { FORMAT_LABEL, ROOM_LABEL } from "../../core/hand/types";
import { BackupError, createBackup, inspectBackup, restoreBackup, type BackupInfo, type RestoreMode } from "../../data/backup";
import { pauseAnalysis, startAnalysis } from "../../data/analyst";
import { desktop } from "../../data/desktop";
import { download, toCsv } from "../../data/download";
import { deleteHands } from "../../data/importer";
import { reportIncident } from "../../data/incidents";
import { clearLibrary, useLibrary } from "../../data/library";
import { writeDocuments } from "../../data/persisted";
import { lastBackup, today } from "../../data/personal";
import { SOURCE_LABEL, sourceOf, useSources, type Source } from "../../data/scope";
import { DEFAULT_SETTINGS, settings } from "../../data/settings";
import { useStore } from "../../data/store";
import { Button } from "../../ui/Button";
import { Confirm, Dialog } from "../../ui/Dialog";
import { dateTime, fileSize, plural } from "../../ui/format";
import { Alert, Card, Progress } from "../../ui/Layout";
import { toast } from "../../ui/toast";

function useStorage() {
  const [state, setState] = useState<{ used: number | null; safe: boolean }>({ used: null, safe: true });
  const refresh = async () => {
    const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
    const safe = Boolean(desktop()) || !navigator.storage?.persisted || (await navigator.storage.persisted());
    setState({ used: estimate?.usage ?? null, safe });
  };
  useEffect(() => void refresh(), []);
  return { ...state, refresh };
}

function Restore({ file, info, onClose }: { file: File; info: BackupInfo; onClose: () => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const mine = useLibrary((state) => state.rows.length);
  const restore = async (mode: RestoreMode) => {
    setFailure(null);
    setProgress(0);
    try {
      await pauseAnalysis();
      const outcome = await restoreBackup(file, mode, (done, total) => setProgress(total ? done / total : 1));
      toast(
        outcome.hands === 0 && outcome.duplicates > 0
          ? "Aucune main à ajouter : elles étaient déjà toutes là."
          : `${plural(outcome.hands, "main restaurée", "mains restaurées")}${outcome.duplicates ? `, ${plural(outcome.duplicates, "déjà présente", "déjà présentes")}` : ""}.`,
      );
      onClose();
      if (settings.get().autoAnalyze) void startAnalysis();
    } catch (error) {
      reportIncident("stockage", "Restauration interrompue", error);
      setFailure(error instanceof BackupError ? error.message : "La restauration s'est arrêtée. Tes mains déjà lues sont gardées : tu peux recommencer.");
      setProgress(null);
    }
  };
  return (
    <Dialog title="Restaurer cette sauvegarde ?" onClose={() => progress === null && onClose()}>
      <div className="stack">
        <p>
          Sauvegarde du <strong>{dateTime(info.at)}</strong>, {plural(info.hands, "main")}.
        </p>
        {failure && <Alert tone="neg">{failure}</Alert>}
        {progress !== null ? (
          <>
            <Progress value={progress} label="Restauration" />
            <p className="small muted" role="status">
              Restauration en cours, ne ferme pas la page.
            </p>
          </>
        ) : (
          <>
            <div className="stack" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
              <Button variant="primary" onClick={() => void restore("fusionner")}>
                Ajouter à mes données
              </Button>
              <p className="small muted">Rien n'est effacé. Les mains déjà présentes ne sont pas comptées deux fois.</p>
            </div>
            <div className="stack" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
              <Button variant="danger" onClick={() => void restore("remplacer")}>
                Remplacer toutes mes données
              </Button>
              <p className="small muted">{mine > 0 ? `Tes ${plural(mine, "main")} actuelles et ton suivi seront effacés.` : "Reprend aussi les réglages de la sauvegarde."}</p>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

type Wipe = { kind: "source"; source: Source; count: number } | { kind: "mains" } | { kind: "tout" };

export function DataSettings() {
  const { counts } = useSources();
  const library = useLibrary();
  const last = useStore(lastBackup);
  const storage = useStorage();
  const input = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState<{ file: File; info: BackupInfo } | null>(null);
  const [wiping, setWiping] = useState<Wipe | null>(null);
  const fresh = library.rows.length - last.hands;

  const save = async () => {
    setSaving(true);
    try {
      const { name, blob } = await createBackup();
      download(name, blob, blob.type);
      toast("Sauvegarde créée.");
    } catch (error) {
      reportIncident("stockage", "Sauvegarde impossible", error);
      toast("La sauvegarde a échoué. La cause est notée dans Diagnostic.", "neg");
    } finally {
      setSaving(false);
    }
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    try {
      setRestoring({ file, info: await inspectBackup(file) });
    } catch (error) {
      toast(error instanceof BackupError ? error.message : "Ce fichier ne s'ouvre pas.", "neg");
    }
  };
  const exportHands = () =>
    download(
      `mains-${today()}.csv`,
      toCsv(
        ["Main", "Date", "Origine", "Format", "Session", "Position", "Cartes", "Gain (bb)", "Gain sans la chance des tapis (bb)", "EV perdue (bb)"],
        library.rows.map((row) => [row.id, row.playedAt, ROOM_LABEL[row.room], FORMAT_LABEL[row.format], row.sessionName, row.position, row.cards, row.net, row.ev, library.decisions.get(row.id)?.evLoss ?? ""]),
      ),
      "text/csv;charset=utf-8",
    );
  const wipe = async (target: Wipe) => {
    await pauseAnalysis();
    if (target.kind === "source") await deleteHands(library.rows.filter((row) => sourceOf(row.room) === target.source).map((row) => row.id));
    else await clearLibrary();
    if (target.kind === "tout") {
      await writeDocuments([], { clear: true });
      settings.set({ ...DEFAULT_SETTINGS, theme: settings.get().theme });
    }
    toast("C'est effacé.");
  };

  return (
    <>
      {!library.persistent && (
        <Alert tone="neg" title="Rien n'est enregistré">
          Le navigateur refuse le stockage, sans doute à cause de la navigation privée. Fais une sauvegarde avant de fermer.
        </Alert>
      )}
      <Card title="Sauvegarde" note="Un seul fichier avec tout : mains, analyses, notes, progression, capital, journal et ranges.">
        <p className="soft">
          {last.at ? `Dernière sauvegarde : ${dateTime(last.at)}.` : "Aucune sauvegarde pour l'instant."}
          {last.at && fresh > 0 && ` ${plural(fresh, "main ajoutée", "mains ajoutées")} depuis.`}
        </p>
        <div className="row">
          <Button variant="primary" icon={Download} busy={saving} onClick={() => void save()}>
            Créer une sauvegarde
          </Button>
          <Button icon={Upload} onClick={() => input.current?.click()}>
            Restaurer un fichier
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept=".gz,.jsonl,.json,application/gzip"
          aria-label="Fichier de sauvegarde"
          onChange={(event) => {
            void open(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <p className="small muted">Fais-en une avant de changer d'appareil, de navigateur, ou de vider ses données. Le fichier n'est pas chiffré : garde-le pour toi.</p>
      </Card>

      <Card title="Place et protection">
        <p className="soft">
          {plural(library.rows.length, "main")} sur cet appareil{storage.used !== null && `, ${fileSize(storage.used)} en tout`}. Rien n'est envoyé sur internet.
        </p>
        {!storage.safe && (
          <Alert
            tone="warn"
            title="Le navigateur peut faire le ménage"
            action={
              <Button
                size="sm"
                icon={ShieldCheck}
                onClick={async () => {
                  const granted = await navigator.storage.persist();
                  toast(granted ? "Données protégées." : "Le navigateur a refusé. Installer l'application règle souvent le problème.", granted ? "pos" : "neg");
                  await storage.refresh();
                }}
              >
                Protéger
              </Button>
            }
          >
            Si l'appareil manque de place, il a le droit d'effacer les données des sites.
          </Alert>
        )}
        <div>
          <Button size="sm" icon={FileSpreadsheet} disabled={library.rows.length === 0} onClick={exportHands}>
            Exporter la liste des mains (CSV)
          </Button>
        </div>
      </Card>

      <Card title="Effacer" note="Définitif. Crée d'abord une sauvegarde si tu hésites.">
        <div className="row">
          {(["exemple", "entrainement"] as const).map(
            (source) =>
              counts[source] > 0 && (
                <Button key={source} size="sm" icon={Trash2} onClick={() => setWiping({ kind: "source", source, count: counts[source] })}>
                  {SOURCE_LABEL[source]} ({plural(counts[source], "main")})
                </Button>
              ),
          )}
          <Button size="sm" icon={Trash2} disabled={library.rows.length === 0} onClick={() => setWiping({ kind: "mains" })}>
            Toutes les mains
          </Button>
          <Button size="sm" variant="danger" icon={Trash2} onClick={() => setWiping({ kind: "tout" })}>
            Tout remettre à zéro
          </Button>
        </div>
      </Card>

      {restoring && <Restore {...restoring} onClose={() => setRestoring(null)} />}
      {wiping && (
        <Confirm title={wiping.kind === "tout" ? "Tout remettre à zéro ?" : "Effacer ces mains ?"} confirm="Effacer définitivement" onClose={() => setWiping(null)} onConfirm={() => void wipe(wiping)}>
          <p>
            {wiping.kind === "source"
              ? `${plural(wiping.count, "main")} (${SOURCE_LABEL[wiping.source].toLowerCase()}), avec leurs analyses et leurs notes.`
              : wiping.kind === "mains"
                ? `${plural(library.rows.length, "main")}, avec leurs analyses, leurs notes et les fiches d'adversaires. Ta progression, ton capital et ton journal restent.`
                : "Mains, analyses, notes, progression, capital, journal, ranges et réglages. L'application repartira comme au premier jour."}
          </p>
        </Confirm>
      )}
    </>
  );
}
