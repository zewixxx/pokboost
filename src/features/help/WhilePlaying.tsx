import { LIVE_ROOMS } from "../../core/rooms/live";
import { Alert, Card } from "../../ui/Layout";

/** Aide → Pendant que tu joues : fermer Pokboost, ranger ses tables, et ce que dit chaque room. */
export function WhilePlaying() {
  return (
    <>
      <Alert tone="warn" title="Ferme Pokboost avant de jouer">
        Pokboost contient un solveur, un calcul d'équité et de l'ICM. La plupart des rooms interdisent ce genre de logiciel pendant que le leur est ouvert, même sans table, et peuvent fermer ton
        compte. Le site compte aussi : ferme l'onglet. Entre deux sessions, tu peux tout utiliser.
      </Alert>

      <Card title="Ranger ses tables" note="Toutes à la même taille, sans chevauchement.">
        <ul className="bullets">
          <li>
            <strong>Avec Range-tables</strong> (version Windows) : bouton « Ranger mes tables » sur l'accueil, ou dans le menu Démarrer. C'est un programme séparé, sans aucune aide au jeu : il lit
            seulement le titre, la place et la taille des fenêtres.
          </li>
          <li>
            <strong>Avec ta room</strong> : beaucoup ont leur propre mosaïque. Chez Winamax, c'est le bouton en forme de grille, au-dessus des tables du Playground.
          </li>
          <li>
            <strong>Avec Windows</strong> : appuie sur Win + Z (Windows 11) pour choisir une disposition, ou Win + une flèche pour coller une table à un bord. C'est Windows lui-même, pas un logiciel ajouté.
          </li>
        </ul>
      </Card>

      <Card title="Ce que disent les rooms" note="Règles relevées en décembre 2026 et reformulées. Elles peuvent changer : le lien mène au règlement.">
        <ul className="rooms">
          {LIVE_ROOMS.map((room) => (
            <li key={room.id}>
              <strong>{room.name}</strong>
              <span className="soft">{room.rule}</span>
              <span className="small muted">
                {room.tables}{" "}
                {room.source && (
                  <a className="link" href={room.source} target="_blank" rel="noreferrer">
                    {room.id === "ggpoker" || room.id === "partypoker" ? "Lire l'article" : "Lire le règlement"}
                  </a>
                )}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
