/** Audio recorded by a parent (letters, syllables…), stored on the device in IndexedDB. */
export interface RecordingStore {
  has(key: string): boolean;
  keys(): string[];
  get(key: string): Promise<Blob | undefined>;
  save(key: string, blob: Blob): Promise<void>;
  remove(key: string): Promise<void>;
  /** Loads the list of keys; call once before `has`. */
  ready(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

const DATABASE = 'brightnest-audio';
const STORE = 'recordings';

function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

export function createIndexedDbRecordings(factory: IDBFactory | undefined = globalThis.indexedDB): RecordingStore {
  const keys = new Set<string>();
  const listeners = new Set<() => void>();
  let database: Promise<IDBDatabase> | undefined;
  let loaded: Promise<void> | undefined;

  const open = () => {
    database ??= new Promise((resolve, reject) => {
      if (!factory) {
        reject(new Error('IndexedDB is unavailable'));
        return;
      }
      const opening = factory.open(DATABASE, 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    return database;
  };
  const store = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);
  const notify = () => listeners.forEach(listener => listener());

  return {
    has: key => keys.has(key),
    keys: () => [...keys].sort(),
    async get(key) {
      if (!keys.has(key)) return undefined;
      return (await request((await store('readonly')).get(key))) as Blob | undefined;
    },
    async save(key, blob) {
      await request((await store('readwrite')).put(blob, key));
      keys.add(key);
      notify();
    },
    async remove(key) {
      await request((await store('readwrite')).delete(key));
      keys.delete(key);
      notify();
    },
    ready() {
      loaded ??= store('readonly')
        .then(objects => request(objects.getAllKeys()))
        .then(all => { all.forEach(key => keys.add(String(key))); notify(); })
        .catch(() => undefined);
      return loaded;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
