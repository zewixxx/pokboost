/** Dossiers suivis : relus à chaque ouverture, ou d'un clic quand le navigateur redemande l'accès. */
import { useState } from "react";
import { FolderPlus, FolderSearch, RefreshCw, X } from "lucide-react";
import { desktop, type FoundFolder } from "../../data/desktop";
import { canRememberFolders, folderAccess, pickDirectory } from "../../data/files";
import { addFolder, folders, removeFolder, syncFolder, type TrackedFolder } from "../../data/importer";
import { reportIncident } from "../../data/incidents";
import type { ImportRecord } from "../../data/library";
import { useStore } from "../../data/store";
import { Button } from "../../ui/Button";
import { dateTime, plural } from "../../ui/format";
import { Badge, Card } from "../../ui/Layout";
import { toast } from "../../ui/toast";

interface FoldersProps {
  busy: boolean;
  /** Enveloppe un import : bloque l'écran et affiche le compte rendu. */
  run: (work: () => Promise<ImportRecord | null>) => Promise<void>;
}

export function Folders({ busy, run }: FoldersProps) {
  const tracked = useStore(folders);
  const bridge = desktop();
  const [found, setFound] = useState<FoundFolder[] | null>(null);
  const [searching, setSearching] = useState(false);

  const sync = (folder: TrackedFolder) =>
    run(async () => {
      if (folder.handle && !(await folderAccess(folder.handle, true))) {
        toast("Accès au dossier refusé.", "neg");
        return null;
      }
      const record = await syncFolder(folder.id);
      if (!record) toast("Rien de nouveau dans ce dossier.");
      return record;
    });
  const follow = (folder: Pick<TrackedFolder, "name" | "dir" | "handle">) => run(async () => syncFolder((await addFolder(folder)).id));

  const choose = async () => {
    if (bridge) {
      const dir = await bridge.chooseFolder();
      if (dir) await follow({ name: dir.split(/[\\/]/).filter(Boolean).pop() ?? dir, dir });
    } else {
      const handle = await pickDirectory();
      if (handle) await follow({ name: handle.name, handle });
    }
  };
  const search = async () => {
    setSearching(true);
    try {
      setFound(await bridge!.findHistories());
    } catch (error) {
      reportIncident("import", "Recherche des dossiers impossible", error);
      setFound([]);
    } finally {
      setSearching(false);
    }
  };

  if (!bridge && !canRememberFolders() && tracked.length === 0) return null;
  const fresh = found?.filter((folder) => !tracked.some((known) => known.dir === folder.dir)) ?? [];

  return (
    <Card title="Dossiers suivis" note="L'application y prend seulement les nouvelles mains, à chaque ouverture.">
      {tracked.length > 0 && (
        <ul className="folders">
          {tracked.map((folder) => (
            <li key={folder.id} className="folders__item">
              <div className="grow">
                <strong className="clip" title={folder.dir}>
                  {folder.name}
                </strong>
                <span className="small muted" style={{ display: "block" }}>
                  {folder.lastSync ? `Relu le ${dateTime(folder.lastSync)} · ${plural(folder.hands, "main")}` : "Pas encore lu"}
                </span>
              </div>
              <Button size="sm" icon={RefreshCw} disabled={busy} onClick={() => void sync(folder)}>
                Relire
              </Button>
              <Button size="sm" variant="ghost" icon={X} aria-label={`Ne plus suivre ${folder.name}`} onClick={() => removeFolder(folder.id)} />
            </li>
          ))}
        </ul>
      )}
      {fresh.length > 0 && (
        <ul className="folders">
          {fresh.map((folder) => (
            <li key={folder.dir} className="folders__item">
              <div className="grow">
                <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
                  <strong>{folder.account ?? folder.room}</strong> <Badge>{folder.room}</Badge>
                </span>
                <span className="small muted clip" style={{ display: "block" }} title={folder.dir}>
                  {plural(folder.files, "fichier")} · {folder.dir}
                </span>
              </div>
              <Button size="sm" variant="primary" disabled={busy} onClick={() => void follow({ name: folder.account ? `${folder.room}, ${folder.account}` : folder.room, dir: folder.dir })}>
                Suivre
              </Button>
            </li>
          ))}
        </ul>
      )}
      {found?.length === 0 && <p className="small soft">Aucun historique aux emplacements habituels. Choisis le dossier toi-même ; l'onglet « Trouver mes fichiers » dit où il se cache.</p>}
      <div className="row">
        {bridge && (
          <Button variant={tracked.length ? "secondary" : "primary"} icon={FolderSearch} busy={searching} disabled={busy} onClick={() => void search()}>
            Chercher mes historiques
          </Button>
        )}
        {(bridge || canRememberFolders()) && (
          <Button icon={FolderPlus} disabled={busy} onClick={() => void choose()}>
            Suivre un dossier
          </Button>
        )}
      </div>
    </Card>
  );
}
