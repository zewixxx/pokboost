/** Contrat entre la version Windows et l'interface : ce que `window.pokboost` sait faire. Types seulement. */

export interface FoundFolder {
  room: string;
  account: string | null;
  dir: string;
  files: number;
}

export interface DesktopFile {
  path: string;
  name: string;
  size: number;
  modified: number;
}

export interface UpdateInfo {
  current: string;
  latest: string;
  newer: boolean;
  url: string;
}

export interface UnlockRequest {
  /** Lien reçu par e-mail. Sans lien : le fichier est cherché dans les téléchargements. */
  url?: string;
  password: string;
}

export interface UnlockOutcome {
  ok: boolean;
  dir: string | null;
  message: string;
}

export interface AiModelInfo {
  id: string;
  label: string;
  description: string;
  sizeGb: number;
  recommended: boolean;
  installed: boolean;
}

export interface AiStatus {
  available: boolean;
  reason?: string;
  models: AiModelInfo[];
  active: string | null;
  downloading: { id: string; percent: number } | null;
}

export interface DesktopBridge {
  /** Dossiers d'historiques trouvés aux emplacements habituels des logiciels de poker. */
  findHistories(): Promise<FoundFolder[]>;
  chooseFolder(): Promise<string | null>;
  listFiles(dir: string): Promise<DesktopFile[]>;
  readFile(path: string): Promise<Uint8Array>;
  unlockWinamax(request: UnlockRequest): Promise<UnlockOutcome>;
  checkUpdate(): Promise<UpdateInfo>;
  openExternal(url: string): Promise<void>;
  /** Rooms dont le logiciel est ouvert : leurs identifiants dans `src/core/rooms/live.ts`. */
  openRooms(): Promise<string[]>;
  /** Ouvre Range-tables, programme séparé qui range les tables, puis ferme Pokboost. */
  rangeTables(): Promise<void>;
  /** Thème choisi : les boutons de la fenêtre et les boîtes de Windows s'y accordent. */
  appearance(theme: "system" | "light" | "dark"): Promise<void>;
  quit(): Promise<void>;
  ai: {
    status(): Promise<AiStatus>;
    download(id: string): Promise<void>;
    cancelDownload(): Promise<void>;
    remove(id: string): Promise<void>;
    ask(prompt: string): Promise<string>;
    /** Rend de quoi arrêter l'écoute. */
    onProgress(listener: (status: AiStatus) => void): () => void;
  };
}
