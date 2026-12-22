import { useRef, useState } from "react";
import { ClipboardPaste, FileUp, FolderOpen, History, Layers, Sparkles, Trash2 } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { ROOM_NAMES } from "../../core/hand/types";
import { isHistoryFile } from "../../core/parsers/common";
import { startAnalysis } from "../../data/analyst";
import { exampleLoading, loadExample, removeExample } from "../../data/example";
import { ACCEPT, fromDrop, fromFile, fromText, type SourceFile } from "../../data/files";
import { importFiles, importProgress } from "../../data/importer";
import { useLibrary, type ImportRecord } from "../../data/library";
import { useSources } from "../../data/scope";
import { settings } from "../../data/settings";
import { useStore } from "../../data/store";
import { Button, LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { Field } from "../../ui/Fields";
import { dateTime, fmt, plural } from "../../ui/format";
import { Alert, Badge, Card, Empty, Progress } from "../../ui/Layout";
import { toast } from "../../ui/toast";
import { Folders } from "./Folders";
import { Report } from "./Report";
import { ROOMS } from "./rooms";
import { WinamaxExport } from "./WinamaxExport";

const TABS = [
  { to: "importer", label: "Importer" },
  { to: "importer/fichiers", label: "Trouver mes fichiers" },
  { to: "importer/historique", label: "Imports passés" },
];

function Dropzone({ busy, onFiles }: { busy: boolean; onFiles: (files: SourceFile[], source: string) => void }) {
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement | null>(null);
  const [over, setOver] = useState(false);
  const send = (list: FileList | null) => {
    const picked = [...(list ?? [])];
    if (picked.length === 0) return;
    const source = picked.length === 1 ? picked[0].name : picked[0].webkitRelativePath.split("/")[0] || plural(picked.length, "fichier");
    onFiles(picked.map((file) => fromFile(file)), source);
  };
  return (
    <div
      className={cx("drop", over && "drop--over")}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        if (busy) return;
        void fromDrop(event.dataTransfer).then((list) => (list.length ? onFiles(list, list.length === 1 ? list[0].name : plural(list.length, "fichier")) : toast("Aucun fichier lisible dans ce dépôt.", "neg")));
      }}
    >
      <span className="empty__icon">
        <FileUp size={26} aria-hidden />
      </span>
      <p className="drop__title">Dépose tes historiques ici</p>
      <p className="muted">
        Fichiers .txt ou .xml, archives .zip ou dossiers entiers.
        <br />
        {ROOM_NAMES}.
      </p>
      <div className="row" style={{ justifyContent: "center" }}>
        <Button variant="primary" disabled={busy} onClick={() => files.current?.click()}>
          Choisir des fichiers
        </Button>
        <Button icon={FolderOpen} disabled={busy} onClick={() => folder.current?.click()}>
          Choisir un dossier
        </Button>
      </div>
      <input
        ref={files}
        type="file"
        hidden
        multiple
        accept={ACCEPT}
        aria-label="Fichiers d'historiques"
        onChange={(event) => {
          send(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={(element) => {
          folder.current = element;
          // React ne connaît pas cet attribut : il transforme le champ en choix de dossier.
          element?.setAttribute("webkitdirectory", "");
        }}
        type="file"
        hidden
        aria-label="Dossier d'historiques"
        onChange={(event) => {
          const list = [...(event.target.files ?? [])].filter((file) => isHistoryFile(file.name));
          if (list.length) onFiles(list.map((file) => fromFile(file)), list[0].webkitRelativePath.split("/")[0] || "Dossier");
          else if (event.target.files?.length) toast("Aucun historique dans ce dossier.", "neg");
          event.target.value = "";
        }}
      />
    </div>
  );
}

function Paste({ busy, onFiles }: { busy: boolean; onFiles: (files: SourceFile[], source: string) => void }) {
  const [text, setText] = useState("");
  return (
    <details className="details">
      <summary>Coller le texte d'une main</summary>
      <div className="stack" style={{ marginTop: "var(--s3)" }}>
        <Field label="Texte de la main">{(id) => <textarea id={id} className="input mono" rows={8} spellCheck={false} value={text} placeholder="Winamax Poker - …" onChange={(event) => setText(event.target.value)} />}</Field>
        <div>
          <Button
            icon={ClipboardPaste}
            disabled={busy || !text.trim()}
            onClick={() => {
              onFiles([fromText(text, "Texte collé")], "Texte collé");
              setText("");
            }}
          >
            Importer ce texte
          </Button>
        </div>
      </div>
    </details>
  );
}

function Example() {
  const { counts } = useSources();
  const loading = useStore(exampleLoading);
  const [removing, setRemoving] = useState(false);
  const remove = async () => {
    setRemoving(true);
    await removeExample();
    setRemoving(false);
    toast("Session d'exemple retirée.");
  };
  return (
    <Card title="Pas d'historique sous la main ?" note={`Une session d'exemple montre tout ce que l'application sait faire. Elle reste à part : jamais mélangée à tes vraies mains.`}>
      <div>
        {counts.exemple ? (
          <Button icon={Trash2} busy={removing} onClick={() => void remove()}>
            Retirer l'exemple ({plural(counts.exemple, "main")})
          </Button>
        ) : (
          <Button icon={Sparkles} busy={loading} onClick={() => void loadExample()}>
            Charger l'exemple
          </Button>
        )}
      </div>
    </Card>
  );
}

function ImportView() {
  const progress = useStore(importProgress);
  const [record, setRecord] = useState<ImportRecord | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = progress !== null;

  const run = async (work: () => Promise<ImportRecord | null>) => {
    setRecord(null);
    setFailed(false);
    try {
      const outcome = await work();
      setRecord(outcome);
      if (outcome?.hands && settings.get().autoAnalyze) void startAnalysis();
    } catch {
      setFailed(true);
    }
  };
  const onFiles = (files: SourceFile[], source: string) => void run(() => importFiles(files, source));

  return (
    <>
      {progress ? (
        <Card title="Lecture en cours" note={progress.source}>
          <Progress value={progress.done} max={progress.files} label="Fichiers lus" />
          <p className="small soft" role="status">
            {fmt(progress.done, 0)} / {plural(progress.files, "fichier")}, {plural(progress.hands, "main trouvée", "mains trouvées")}
          </p>
        </Card>
      ) : (
        <Dropzone busy={busy} onFiles={onFiles} />
      )}
      {failed && (
        <Alert tone="neg" title="L'import s'est arrêté">
          Les mains déjà lues sont gardées. La cause est notée dans Réglages → Diagnostic : relance ensuite l'import, rien ne sera compté deux fois.
        </Alert>
      )}
      {record && (
        <Card title={record.hands ? "Import terminé" : record.duplicates ? "Rien de nouveau" : "Aucune main ajoutée"} note={record.source === plural(record.files, "fichier") ? record.source : `${record.source}, ${plural(record.files, "fichier")}`}>
          <Report record={record} />
          {record.hands > 0 && (
            <div className="row">
              <LinkButton variant="primary" icon={Layers} to="mains">
                Voir mes mains
              </LinkButton>
              <LinkButton to="stats">Mes statistiques</LinkButton>
            </div>
          )}
        </Card>
      )}
      <Paste busy={busy} onFiles={onFiles} />
      <Folders busy={busy} run={run} />
      <WinamaxExport busy={busy} run={run} />
      <Example />
      <p className="small muted">Tout est lu et gardé sur cet appareil. Aucune main ne part sur internet.</p>
    </>
  );
}

function FindFiles() {
  return (
    <>
      {ROOMS.map((room) => (
        <Card
          key={room.id}
          title={
            <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
              {room.name} {room.beta && <Badge tone="warn">Bêta</Badge>}
            </span>
          }
        >
          <ol className="bullets">
            {room.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {room.folders.length > 0 && (
            <ul className="paths">
              {room.folders.map((folder) => (
                <li key={folder.path}>
                  <span className="small muted">{folder.system}</span>
                  <code className="mono small">{folder.path}</code>
                </li>
              ))}
            </ul>
          )}
          {room.note && <p className="small muted">{room.note}</p>}
        </Card>
      ))}
      <Alert title="Le dossier est introuvable ?">Sous Windows, colle le chemin dans la barre d'adresse de l'explorateur de fichiers. « %APPDATA% » et « %LOCALAPPDATA% » y sont remplacés tout seuls.</Alert>
    </>
  );
}

function Past() {
  const imports = useLibrary((state) => state.imports);
  if (imports.length === 0)
    return (
      <Empty icon={History} title="Aucun import pour l'instant" action={<LinkButton to="importer">Importer mes mains</LinkButton>}>
        Chaque import laissera ici son compte rendu : mains ajoutées, écartées, et la raison.
      </Empty>
    );
  return (
    <Card flush>
      <ul className="entries">
        {imports.map((record) => (
          <li key={record.id} className="entry">
            <details className="details">
              <summary>
                <strong>{record.source}</strong> · {dateTime(record.at)} · {plural(record.hands, "main ajoutée", "mains ajoutées")}
                {record.errors > 0 && ` · ${plural(record.errors, "erreur")}`}
              </summary>
              <div style={{ marginTop: "var(--s4)" }}>
                <Report record={record} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const VIEWS: Record<string, { lead: string; View: () => React.ReactNode }> = {
  "": { lead: "Ajoute tes parties pour les revoir, les analyser et suivre tes progrès.", View: ImportView },
  fichiers: { lead: "Où chaque room range tes mains, et le réglage à activer.", View: FindFiles },
  historique: { lead: "Le compte rendu de chaque import.", View: Past },
};

export default function ImportPage({ route }: PageRoute) {
  const id = route.segments[1] ?? "";
  const { lead, View } = VIEWS[id] ?? VIEWS[""];
  return (
    <Page title="Importer" lead={lead} tabs={{ items: TABS, current: id in VIEWS && id ? `importer/${id}` : "importer" }}>
      <View />
    </Page>
  );
}
