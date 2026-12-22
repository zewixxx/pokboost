import { useState } from "react";
import { Download, LayoutGrid } from "lucide-react";
import { RELEASES } from "../../app/links";
import { href } from "../../app/router";
import { liveRoom, type LiveRoom } from "../../core/rooms/live";
import { desktop } from "../../data/desktop";
import { reportIncident } from "../../data/incidents";
import { checkRooms, openRooms } from "../../data/rooms";
import { useStore } from "../../data/store";
import { Button, ExternalButton } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Alert } from "../../ui/Layout";
import { toast } from "../../ui/toast";

/** Sur l'accueil : ouvre Range-tables, le petit programme qui range les tables de poker. */
export function TablesButton() {
  const [open, setOpen] = useState(false);
  return (
    <span className="only-wide">
      <Button
        icon={LayoutGrid}
        aria-haspopup="dialog"
        onClick={() => {
          void checkRooms();
          setOpen(true);
        }}
      >
        Ranger mes tables
      </Button>
      {open && <TablesDialog onClose={() => setOpen(false)} />}
    </span>
  );
}

function TablesDialog({ onClose }: { onClose: () => void }) {
  const bridge = desktop();
  const rooms = useStore(openRooms)
    .map(liveRoom)
    .filter((room): room is LiveRoom => room !== undefined);
  const [starting, setStarting] = useState(false);
  // GGPoker et PartyPoker n'acceptent aucun outil à côté du leur, pas même celui-ci.
  const refused = rooms.find((room) => room.id === "ggpoker" || room.id === "partypoker");

  const start = async () => {
    setStarting(true);
    try {
      await bridge?.rangeTables();
    } catch (error) {
      setStarting(false);
      reportIncident("interface", "Range-tables ne s'ouvre pas", error);
      toast(error instanceof Error ? error.message : "Range-tables ne s'ouvre pas.", "neg");
    }
  };

  return (
    <Dialog
      title="Ranger mes tables"
      onClose={onClose}
      footer={
        bridge ? (
          <>
            <Button onClick={onClose}>Plus tard</Button>
            <Button variant="primary" icon={LayoutGrid} busy={starting} disabled={Boolean(refused)} onClick={() => void start()}>
              Ouvrir Range-tables et fermer Pokboost
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Fermer</Button>
            <ExternalButton variant="primary" url={RELEASES} icon={Download}>
              Télécharger pour Windows
            </ExternalButton>
          </>
        )
      }
    >
      <div className="stack">
        {refused ? (
          <Alert tone="neg" title={`${refused.name} est ouvert`}>
            {refused.rule} {refused.tables}
          </Alert>
        ) : bridge ? (
          <>
            <p className="soft">
              Range-tables, un petit programme à part, met toutes tes tables à la même taille, sans qu'elles se chevauchent, sur l'écran de ton choix. Ouvre tes tables, puis clique sur « Ranger
              maintenant » ou appuie sur Ctrl + Alt + R. Un bouton remet tout comme avant.
            </p>
            <p className="soft">
              Pokboost se ferme en même temps : il contient un solveur, et les rooms interdisent ce genre de logiciel pendant que tu joues. Range-tables n'en contient pas et ne regarde que le titre, la
              place et la taille des fenêtres.
            </p>
          </>
        ) : (
          <p className="soft">
            Un site n'a pas le droit de déplacer les fenêtres d'autres logiciels : le rangement se fait avec la version Windows. Pendant que tu joues, ferme aussi cet onglet : les rooms interdisent les
            solveurs à côté de leur logiciel.
          </p>
        )}
        {rooms
          .filter((room) => room !== refused)
          .map((room) => (
            <Alert key={room.id} tone={room.strict ? "warn" : "info"} title={room.name}>
              {room.tables}
            </Alert>
          ))}
        <p className="small muted">
          <a className="link" href={href("aide/en-jeu")} onClick={onClose}>
            Ce que chaque room autorise, et comment ranger ses tables sans logiciel
          </a>
        </p>
      </div>
    </Dialog>
  );
}
