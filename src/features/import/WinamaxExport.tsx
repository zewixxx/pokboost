/** Version Windows : ouvre l'export complet que Winamax envoie par e-mail. */
import { useState } from "react";
import { Unlock } from "lucide-react";
import { desktop } from "../../data/desktop";
import { addFolder, syncFolder } from "../../data/importer";
import type { ImportRecord } from "../../data/library";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Fields";
import { Alert, Card } from "../../ui/Layout";

export function WinamaxExport({ busy, run }: { busy: boolean; run: (work: () => Promise<ImportRecord | null>) => Promise<void> }) {
  const bridge = desktop();
  const [url, setUrl] = useState("");
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  if (!bridge) return null;

  const open = () =>
    run(async () => {
      setFailure(null);
      const outcome = await bridge.unlockWinamax({ ...(url.trim() ? { url: url.trim() } : {}), password });
      if (!outcome.ok || !outcome.dir) {
        setFailure(outcome.message);
        return null;
      }
      setPassword("");
      return syncFolder((await addFolder({ name: "Export Winamax", dir: outcome.dir })).id);
    });

  return (
    <Card title="Export Winamax reçu par e-mail" note="L'historique complet se demande sur le site, dans Mon compte. Winamax envoie un lien et un mot de passe.">
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void open();
        }}
      >
        <TextField label="Lien de téléchargement" type="url" value={url} onChange={setUrl} placeholder="https://…" hint="Laisse vide pour choisir un fichier .dat déjà téléchargé." />
        <TextField label="Mot de passe du message" type="password" autoComplete="off" value={password} onChange={setPassword} hint="Il sert uniquement à ouvrir le fichier, et n'est pas gardé." />
        {failure && <Alert tone="neg">{failure}</Alert>}
        <div>
          <Button type="submit" icon={Unlock} disabled={busy || !password}>
            Ouvrir l'export
          </Button>
        </div>
      </form>
    </Card>
  );
}
