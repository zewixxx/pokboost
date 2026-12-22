/** Rooms ouvertes sur l'ordinateur, d'après les noms des programmes en cours : rien d'autre n'est lu, ni gardé. */
import { execFile } from "node:child_process";
import { roomsFrom } from "../src/core/rooms/live";

const tasks = (): Promise<string> =>
  new Promise((resolve, reject) =>
    execFile("tasklist", ["/FO", "CSV", "/NH"], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, output) => (error ? reject(error) : resolve(output))),
  );

/** Première colonne de la liste de Windows : `"Winamax.exe","1234",…`. */
export const programNames = (list: string): string[] => list.split(/\r?\n/).flatMap((line) => /^"([^"]+)"/.exec(line)?.[1] ?? []);

export async function openRooms(list: () => Promise<string> = tasks): Promise<string[]> {
  if (list === tasks && process.platform !== "win32") return [];
  return roomsFrom(programNames(await list())).map((room) => room.id);
}
