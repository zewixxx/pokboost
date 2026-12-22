/**
 * Stockage local. Tout reste dans le navigateur (IndexedDB) : aucune donnée ne part sur un serveur.
 * Si le navigateur l'interdit (navigation privée stricte, tests), on travaille en mémoire
 * et l'interface prévient que rien ne sera gardé.
 */
export const STORES = ["hands", "rows", "analyses", "decisions", "results", "players", "marks", "imports", "kv"] as const;
export type StoreName = (typeof STORES)[number];

export interface WriteOperation {
  store: StoreName;
  put?: readonly (readonly [key: string, value: unknown])[];
  remove?: readonly string[];
}

export interface Database {
  readonly persistent: boolean;
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getMany<T>(store: StoreName, keys: readonly string[]): Promise<(T | undefined)[]>;
  getAll<T>(store: StoreName): Promise<T[]>;
  entries<T>(store: StoreName): Promise<[string, T][]>;
  keys(store: StoreName): Promise<string[]>;
  /** Toutes les écritures passent ensemble, ou aucune. */
  write(operations: readonly WriteOperation[]): Promise<void>;
  clear(stores: readonly StoreName[]): Promise<void>;
}

/** Nom d'avant Pokboost, gardé exprès : le changer cacherait les mains déjà enregistrées. Il ne s'affiche nulle part. */
const NAME = "projet-pok";
const VERSION = 1;

const settled = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Écriture annulée"));
    transaction.onerror = () => reject(transaction.error);
  });

class IndexedDatabase implements Database {
  readonly persistent = true;

  constructor(private readonly db: IDBDatabase) {}

  get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return settled(this.db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>;
  }

  getMany<T>(store: StoreName, keys: readonly string[]): Promise<(T | undefined)[]> {
    const source = this.db.transaction(store).objectStore(store);
    return Promise.all(keys.map((key) => settled(source.get(key)) as Promise<T | undefined>));
  }

  getAll<T>(store: StoreName): Promise<T[]> {
    return settled(this.db.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
  }

  async entries<T>(store: StoreName): Promise<[string, T][]> {
    const source = this.db.transaction(store).objectStore(store);
    const [keys, values] = await Promise.all([settled(source.getAllKeys()), settled(source.getAll())]);
    return keys.map((key, i) => [String(key), values[i] as T]);
  }

  async keys(store: StoreName): Promise<string[]> {
    return (await settled(this.db.transaction(store).objectStore(store).getAllKeys())).map(String);
  }

  async write(operations: readonly WriteOperation[]): Promise<void> {
    if (operations.length === 0) return;
    const transaction = this.db.transaction([...new Set(operations.map((operation) => operation.store))], "readwrite");
    const done = finished(transaction);
    for (const { store, put = [], remove = [] } of operations) {
      const target = transaction.objectStore(store);
      for (const [key, value] of put) target.put(value, key);
      for (const key of remove) target.delete(key);
    }
    await done;
  }

  async clear(stores: readonly StoreName[]): Promise<void> {
    const transaction = this.db.transaction([...stores], "readwrite");
    const done = finished(transaction);
    for (const store of stores) transaction.objectStore(store).clear();
    await done;
  }
}

/** Même contrat, sans persistance. Les valeurs sont copiées, comme le ferait IndexedDB. */
export class MemoryDatabase implements Database {
  readonly persistent = false;
  private readonly stores = new Map<StoreName, Map<string, unknown>>(STORES.map((name) => [name, new Map()]));

  private of(store: StoreName): Map<string, unknown> {
    return this.stores.get(store)!;
  }

  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return this.of(store).get(key) as T | undefined;
  }

  async getMany<T>(store: StoreName, keys: readonly string[]): Promise<(T | undefined)[]> {
    return keys.map((key) => this.of(store).get(key) as T | undefined);
  }

  async getAll<T>(store: StoreName): Promise<T[]> {
    return [...this.of(store).values()] as T[];
  }

  async entries<T>(store: StoreName): Promise<[string, T][]> {
    return [...this.of(store).entries()] as [string, T][];
  }

  async keys(store: StoreName): Promise<string[]> {
    return [...this.of(store).keys()];
  }

  async write(operations: readonly WriteOperation[]): Promise<void> {
    for (const { store, put = [], remove = [] } of operations) {
      for (const [key, value] of put) this.of(store).set(key, value);
      for (const key of remove) this.of(store).delete(key);
    }
  }

  async clear(stores: readonly StoreName[]): Promise<void> {
    for (const store of stores) this.of(store).clear();
  }
}

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      for (const store of STORES) if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
    };
    request.onsuccess = () => {
      // Une autre fenêtre veut mettre la base à jour : on lui laisse la place.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Base occupée par une autre fenêtre"));
  });
}

let opening: Promise<Database> | null = null;

/** Base partagée par toute l'application. */
export function database(): Promise<Database> {
  opening ??= (async () => {
    if (typeof indexedDB === "undefined") return new MemoryDatabase();
    try {
      return new IndexedDatabase(await openIndexedDb());
    } catch {
      return new MemoryDatabase();
    }
  })();
  return opening;
}

/** Tests : repart d'une base vide. */
export function resetDatabase(db: Database = new MemoryDatabase()): void {
  opening = Promise.resolve(db);
}
