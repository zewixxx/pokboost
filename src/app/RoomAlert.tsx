import { liveRoom, type LiveRoom } from "../core/rooms/live";
import { desktop } from "../data/desktop";
import { openRooms } from "../data/rooms";
import { useStore } from "../data/store";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Layout";
import { href } from "./router";

const list = new Intl.ListFormat("fr", { type: "conjunction" });

/** Une room est ouverte : Pokboost contient un solveur, mieux vaut le fermer avant de jouer. Absent sur le site. */
export function RoomAlert() {
  const rooms = useStore(openRooms)
    .map(liveRoom)
    .filter((room): room is LiveRoom => room !== undefined);
  if (!rooms.length) return null;
  const strict = rooms.find((room) => room.strict);
  return (
    <div className="room-alert">
      <Alert
        tone={strict ? "warn" : "info"}
        title={`${list.format(rooms.map((room) => room.name))} ${rooms.length > 1 ? "sont ouverts" : "est ouvert"}`}
        live
        action={
          <Button size="sm" onClick={() => void desktop()?.quit()}>
            Fermer Pokboost
          </Button>
        }
      >
        {(strict ?? rooms[0]).rule}{" "}
        <a className="link" href={href("aide/en-jeu")}>
          Ce que disent les rooms
        </a>
      </Alert>
    </div>
  );
}
