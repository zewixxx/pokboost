/** Petits documents personnels (entraînement, capital, journal, ranges) : un état partagé et sauvé tout seul. */
import { database } from "./db";
import { reportIncident } from "./incidents";
import { createStore, type Store } from "./store";
import { announce } from "./tabs";

export interface Persisted<T> extends Store<T> {
  readonly key: string;
  /** Lit la valeur enregistrée. Sans effet si c'est déjà fait. */
  load(): Promise<void>;
  /** Relit la valeur enregistrée : elle a changé ailleurs. */
  reload(): Promise<void>;
  /** Attend que la dernière modification soit écrite. */
  flush(): Promise<void>;
}

const registry = new Map<string, Persisted<never>>();

/**
 * Déclare un document. Il peut l'être par un écran chargé à la demande : `App` lit alors sa valeur
 * avant le premier affichage, et une modification faite avant cette lecture est appliquée après elle.
 */
export function persisted<T>(key: string, initial: T, revive: (saved: T) => T = (saved) => saved): Persisted<T> {
  const store = createStore<T>(initial);
  let loaded = false;
  let loading: Promise<void> | null = null;
  let reading = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writing: Promise<void> = Promise.resolve();

  const read = async () => {
    const saved = await (await database()).get<T>("kv", key);
    reading = true;
    store.set(saved === undefined ? initial : revive(saved));
    reading = false;
    loaded = true;
  };

  const save = () => {
    timer = null;
    const value = store.get();
    writing = writing
      .then(async () => {
        await (await database()).write([{ store: "kv", put: [[key, value]] }]);
        announce({ kind: "document", key });
      })
      .catch((error: unknown) => reportIncident("stockage", `Enregistrement impossible (${key})`, error));
    return writing;
  };

  store.subscribe(() => {
    if (reading) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, 250);
  });

  const document: Persisted<T> = {
    get: store.get,
    subscribe: store.subscribe,
    set(next) {
      if (loaded) store.set(next);
      else void document.load().then(() => loaded && store.set(next));
    },
    key,
    load() {
      loading ??= read().catch((error: unknown) => {
        loading = null;
        reportIncident("stockage", `Lecture impossible (${key})`, error);
      });
      return loading;
    },
    async reload() {
      // Une modification locale pas encore écrite est plus récente que ce qui est enregistré.
      if (loaded && !timer) await read();
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        await save();
      } else await writing;
    },
  };
  registry.set(key, document as unknown as Persisted<never>);
  return document;
}

const all = <R>(work: (document: Persisted<never>) => Promise<R>): Promise<R[]> => Promise.all([...registry.values()].map(work));

export const loadAllDocuments = (): Promise<void[]> => all((document) => document.load());
export const flushAllDocuments = (): Promise<void[]> => all((document) => document.flush());
export const reloadDocument = async (key: string): Promise<void> => registry.get(key)?.reload();

/** Contenu enregistré de tous les documents, y compris ceux d'écrans jamais ouverts pendant cette visite. */
export async function savedDocuments(): Promise<[string, unknown][]> {
  await flushAllDocuments();
  return (await database()).entries<unknown>("kv");
}

/** Remplace des documents enregistrés (tous, avec `clear`) et met à jour ceux qui sont en mémoire. */
export async function writeDocuments(put: readonly (readonly [string, unknown])[], { clear = false } = {}): Promise<void> {
  await flushAllDocuments();
  const db = await database();
  if (clear) await db.clear(["kv"]);
  if (put.length) await db.write([{ store: "kv", put }]);
  await all((document) => document.reload());
}
