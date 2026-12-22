/** Version Windows : la même application que le site, dans sa fenêtre, avec l'accès aux historiques du disque. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, totalmem } from "node:os";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, screen, session, shell, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from "electron";
import { Assistant } from "./ai/assistant";
import { checkRunner, loadRunner } from "./ai/runner";
import type { UnlockRequest } from "./bridge";
import { Folders } from "./folders";
import { liveRoom } from "../src/core/rooms/live";
import { findHistories } from "./histories";
import { startRangeTables } from "./range-tables";
import { openRooms } from "./rooms";
import { ORIGIN, SCHEME, serve } from "./site";
import { checkUpdate } from "./updates";
import { openExport } from "./winamax";

/** « npm run electron:dev » : l'interface vient du serveur de développement. */
const DEV_SERVER = !app.isPackaged && process.argv.includes("--dev") ? "http://localhost:5173" : null;
const HOME = DEV_SERVER ?? ORIGIN;
const own = (url: string) => url === HOME || url.startsWith(`${HOME}/`);

/**
 * Jusqu'en décembre 2026, l'application s'appelait Projet-pok : les mains du joueur sont dans le dossier de ce nom.
 * On continue de s'en servir quand il existe. Un dossier donné au lancement (essais) passe avant tout.
 */
const FORMER = path.join(app.getPath("appData"), "projet-pok");
if (!app.commandLine.hasSwitch("user-data-dir") && existsSync(FORMER)) app.setPath("userData", FORMER);

const data = (name: string) => path.join(app.getPath("userData"), name);
const request: typeof fetch = (input, init) => net.fetch(input as string, init);

let window: BrowserWindow | null = null;

/* ── Fenêtre ────────────────────────────────────────────────────── */

type Theme = "system" | "light" | "dark";

interface Placement {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized?: boolean;
  /** Thème de la dernière fois : la fenêtre s'ouvre tout de suite dans la bonne teinte. */
  theme?: Theme;
}

/** Il n'y a pas de barre de titre : les boutons de la fenêtre sont posés sur l'interface, dans sa couleur. */
const controls = () => ({ color: "#00000000", symbolColor: nativeTheme.shouldUseDarkColors ? "#b3bdcc" : "#434a57", height: 38 });

/** Taille et place de la dernière fois, si elles tombent encore sur un écran branché. */
function lastPlacement(): Placement {
  try {
    const saved = JSON.parse(readFileSync(data("fenetre.json"), "utf8")) as Required<Placement>;
    const { x, y, width, height } = screen.getDisplayMatching(saved).workArea;
    if (["light", "dark"].includes(saved.theme)) nativeTheme.themeSource = saved.theme;
    if (saved.x < x + width - 80 && saved.x + saved.width > x + 80 && saved.y >= y && saved.y < y + height - 80) return saved;
  } catch {
    // Premier lancement, ou fichier illisible.
  }
  return { width: 1400, height: 900 };
}

function openExternal(url: string): void {
  if (/^https:\/\//i.test(url)) void shell.openExternal(url);
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Une room est ouverte au démarrage : Pokboost propose de rester fermé pendant la partie. */
async function askBeforeOpening(): Promise<boolean> {
  const ids = await Promise.race([openRooms().catch(() => []), sleep(1500).then(() => [])]);
  const room = ids.map(liveRoom).find((found) => found?.strict);
  if (!room) return true;
  const shortcut = app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR ? ", ouvre « Ranger mes tables » dans le menu Démarrer" : ", utilise Range-tables";
  const { response } = await dialog.showMessageBox({
    type: "warning",
    title: "Pokboost",
    message: `${room.name} est ouvert`,
    detail: `${room.rule}\n\nFerme Pokboost avant de jouer. Pour ranger tes tables${shortcut}.`,
    buttons: ["Fermer Pokboost", "Ouvrir quand même"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return response === 1;
}

function createWindow(): void {
  const { maximized, x, y, width, height } = lastPlacement();
  const win = new BrowserWindow({
    ...(x !== undefined && y !== undefined ? { x, y } : {}),
    width,
    height,
    minWidth: 420,
    minHeight: 560,
    title: "Pokboost",
    icon: path.join(app.getAppPath(), "build/icon.png"),
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: controls(),
    // Couleurs de l'interface : pas d'éclair blanc ou noir avant le premier affichage.
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#07090d" : "#f3f3f1",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Le correcteur téléchargerait des dictionnaires : rien ne part sur internet sans demande.
      spellcheck: false,
    },
  });
  window = win;
  if (maximized) win.maximize();
  win.once("ready-to-show", () => win.show());
  const recolor = () => win.setTitleBarOverlay(controls());
  nativeTheme.on("updated", recolor);
  win.on("close", () => writeFileSync(data("fenetre.json"), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized(), theme: nativeTheme.themeSource })));
  win.on("closed", () => {
    nativeTheme.off("updated", recolor);
    window = null;
  });

  // La fenêtre n'affiche que l'application : tout le reste s'ouvre dans le navigateur.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (own(url)) return;
    event.preventDefault();
    openExternal(url);
  });
  win.webContents.on("context-menu", (_event, { isEditable, selectionText, editFlags }) => {
    const items: MenuItemConstructorOptions[] = [
      ...(isEditable ? [{ role: "cut", label: "Couper", enabled: editFlags.canCut } as const] : []),
      ...(isEditable || selectionText ? [{ role: "copy", label: "Copier", enabled: editFlags.canCopy } as const] : []),
      ...(isEditable ? [{ role: "paste", label: "Coller", enabled: editFlags.canPaste } as const] : []),
    ];
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  void win.loadURL(`${HOME}/`);
}

/** Ce menu ne s'affiche pas : il donne les raccourcis habituels (copier, zoomer, recharger, plein écran). */
const menu = (): Menu =>
  Menu.buildFromTemplate([
    {
      label: "Pokboost",
      submenu: [{ role: "reload", label: "Recharger" }, ...(DEV_SERVER ? [{ role: "toggleDevTools" } as const] : []), { type: "separator" }, { role: "quit", label: "Quitter" }],
    },
    {
      label: "Édition",
      submenu: [
        { role: "undo", label: "Annuler" },
        { role: "redo", label: "Rétablir" },
        { type: "separator" },
        { role: "cut", label: "Couper" },
        { role: "copy", label: "Copier" },
        { role: "paste", label: "Coller" },
        { role: "selectAll", label: "Tout sélectionner" },
      ],
    },
    {
      label: "Affichage",
      submenu: [
        { role: "zoomIn", label: "Agrandir" },
        // Sur un clavier français, « + » se tape avec Maj : « = » doit suffire.
        { role: "zoomIn", accelerator: "CommandOrControl+=", visible: false },
        { role: "zoomOut", label: "Réduire" },
        { role: "resetZoom", label: "Taille normale" },
        { type: "separator" },
        { role: "togglefullscreen", label: "Plein écran" },
      ],
    },
  ]);

/* ── Demandes de l'interface ────────────────────────────────────── */

function handle<Args extends unknown[], Result>(channel: string, work: (...args: Args) => Result | Promise<Result>): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (!own(event.senderFrame?.url ?? "")) throw new Error("Demande refusée");
    return work(...(args as Args));
  });
}

const choose = async (options: Electron.OpenDialogOptions): Promise<string | null> => {
  const { filePaths } = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options));
  return filePaths[0] ?? null;
};

function answerRequests(): void {
  const folders = new Folders(data("dossiers.json"));
  const assistant = new Assistant({
    folder: data("modeles"),
    memoryGb: totalmem() / 1024 ** 3,
    request,
    check: checkRunner,
    load: (file) => loadRunner(file, Math.max(1, Math.floor(availableParallelism() / 2))),
    changed: (status) => window?.webContents.send("ai:changed", status),
  });

  handle("findHistories", async () => {
    const found = await findHistories({
      programs: [app.getPath("documents"), app.getPath("appData"), process.env.LOCALAPPDATA ?? "", app.getPath("desktop"), "C:\\Programs"].filter(Boolean),
      // L'ancienne version 0.1 gardait une copie des historiques importés : elle reste proposée.
      open: [app.getPath("downloads"), data("winamax-analyzer/downloads")],
    });
    await folders.allow(...found.map(({ dir }) => dir));
    return found;
  });
  handle("chooseFolder", async () => {
    const dir = await choose({ title: "Dossier d'historiques", properties: ["openDirectory"] });
    if (dir) await folders.allow(dir);
    return dir;
  });
  handle("listFiles", (dir: string) => folders.list(dir));
  handle("readFile", (file: string) => folders.read(file));
  handle("unlockWinamax", async (demand: UnlockRequest) => {
    const outcome = await openExport(demand, {
      folder: data("exports"),
      request,
      choose: () =>
        choose({
          title: "Export reçu de Winamax",
          defaultPath: app.getPath("downloads"),
          filters: [{ name: "Export Winamax", extensions: ["dat", "zip"] }, { name: "Tous les fichiers", extensions: ["*"] }],
          properties: ["openFile"],
        }),
    });
    if (outcome.dir) await folders.allow(outcome.dir);
    return outcome;
  });
  handle("checkUpdate", () => checkUpdate(app.getVersion(), request));
  handle("openExternal", openExternal);
  handle("openRooms", () => openRooms());
  handle("rangeTables", async () => {
    const source = app.isPackaged ? path.join(process.resourcesPath, "range-tables", "Range-tables.exe") : path.join(app.getAppPath(), "electron-dist", "range-tables", "Range-tables.exe");
    await startRangeTables(source, path.join(process.env.LOCALAPPDATA ?? app.getPath("appData"), "Range-tables"));
    // Le temps que l'outil s'affiche, puis Pokboost laisse la place au jeu.
    setTimeout(() => app.quit(), 600);
  });
  handle("appearance", (theme: Theme) => {
    if (["system", "light", "dark"].includes(theme)) nativeTheme.themeSource = theme;
  });
  handle("quit", () => app.quit());

  handle("ai:status", async () => {
    await assistant.ready();
    return assistant.status();
  });
  handle("ai:download", (id: string) => assistant.download(id));
  handle("ai:cancelDownload", () => assistant.cancelDownload());
  handle("ai:remove", (id: string) => assistant.remove(id));
  handle("ai:ask", (prompt: string) => assistant.ask(prompt));
}

/* ── Démarrage ──────────────────────────────────────────────────── */

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);
// La même que dans electron-builder.yml, pour que l'épingle de la barre des tâches suive.
app.setAppUserModelId("com.poker.projet-pok");

// Deux fenêtres écriraient en même temps dans les mêmes données : la seconde montre simplement la première.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(() => {
    protocol.handle(SCHEME, ({ url }) => serve(path.join(app.getAppPath(), "dist"), url));
    // L'interface ne demande que la copie dans le presse-papiers ; tout le reste est refusé.
    session.defaultSession.setPermissionRequestHandler((_contents, permission, answer) => answer(permission === "clipboard-sanitized-write"));
    Menu.setApplicationMenu(menu());
    answerRequests();
    void askBeforeOpening().then((open) => (open ? createWindow() : app.quit()));
  });
}
