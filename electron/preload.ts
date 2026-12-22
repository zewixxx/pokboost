/** Seul lien entre l'interface et l'ordinateur : une liste fermée de demandes, définie dans `bridge.ts`. */
import { contextBridge, ipcRenderer } from "electron";
import type { AiStatus, DesktopBridge } from "./bridge";

/** Electron entoure les messages d'erreur de texte technique : on ne garde que le nôtre. */
const call = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args).catch((error: Error) => {
    throw new Error(error.message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, ""));
  });

const bridge: DesktopBridge = {
  findHistories: () => call("findHistories"),
  chooseFolder: () => call("chooseFolder"),
  listFiles: (dir) => call("listFiles", dir),
  readFile: (path) => call("readFile", path),
  unlockWinamax: (request) => call("unlockWinamax", request),
  checkUpdate: () => call("checkUpdate"),
  openExternal: (url) => call("openExternal", url),
  openRooms: () => call("openRooms"),
  rangeTables: () => call("rangeTables"),
  appearance: (theme) => call("appearance", theme),
  quit: () => call("quit"),
  ai: {
    status: () => call("ai:status"),
    download: (id) => call("ai:download", id),
    cancelDownload: () => call("ai:cancelDownload"),
    remove: (id) => call("ai:remove", id),
    ask: (prompt) => call("ai:ask", prompt),
    onProgress(listener) {
      const relay = (_event: unknown, status: AiStatus) => listener(status);
      ipcRenderer.on("ai:changed", relay);
      return () => void ipcRenderer.off("ai:changed", relay);
    },
  },
};

contextBridge.exposeInMainWorld("pokboost", bridge);
