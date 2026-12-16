// Minimalna atrapa IndexedDB do testów warstwy pamięci w Node.
// Celowo restrykcyjna jak starsze WebKit (Safari ≤ 14): transakcja jest aktywna tylko w chwili
// utworzenia (do końca bieżącego zadania) i w trakcie synchronicznej obsługi onsuccess. Kod, który
// po `await` w transakcji wysyła kolejne żądanie, dostaje TransactionInactiveError.

type Key = string | number;

class FakeStore {
  readonly data = new Map<Key, unknown>();
  readonly indexes = new Map<string, string>();
  readonly keyPath: string;
  constructor(keyPath: string) {
    this.keyPath = keyPath;
  }
}

function getPath(obj: any, path: string): any {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

const clone = <T>(x: T): T => (x === undefined ? x : structuredClone(x));

class FakeRequest<T = unknown> {
  result: T | undefined;
  error: Error | null = null;
  onsuccess: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onupgradeneeded: ((e: unknown) => void) | null = null;
}

export class TransactionInactiveError extends Error {
  override name = "TransactionInactiveError";
}

class FakeTransaction {
  active = true;
  pending = 0;
  finished = false;
  error: Error | null = null;
  oncomplete: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  private db: FakeDatabase;
  private names: string[];
  readonly mode: string;
  constructor(db: FakeDatabase, names: string[], mode: string) {
    this.db = db;
    this.names = names;
    this.mode = mode;
    // Aktywna do końca zadania, w którym ją utworzono (mikrozadania tego zadania jeszcze się łapią).
    setTimeout(() => {
      this.active = false;
      this.maybeCommit();
    }, 0);
  }

  objectStore(name: string) {
    if (!this.names.includes(name)) throw new Error(`NotFoundError: ${name} poza zakresem transakcji`);
    const store = this.db.stores.get(name)!;
    const tx = this;
    const op = <T>(fn: () => T) => tx.request(fn);
    const api = {
      get: (key: Key) => op(() => clone(store.data.get(key))),
      getAll: () => op(() => [...store.data.values()].map(clone)),
      count: (key?: Key) => op(() => (key === undefined ? store.data.size : store.data.has(key) ? 1 : 0)),
      put: (value: any) => {
        if (tx.mode !== "readwrite") throw new Error("ReadOnlyError");
        return op(() => {
          const key = getPath(value, store.keyPath);
          store.data.set(key, clone(value));
          return key;
        });
      },
      delete: (key: Key) => {
        if (tx.mode !== "readwrite") throw new Error("ReadOnlyError");
        return op(() => void store.data.delete(key));
      },
      index: (indexName: string) => ({
        getAll: (key: unknown) => op(() => [...store.data.values()].filter((v) => getPath(v, store.indexes.get(indexName)!) === key).map(clone)),
      }),
      createIndex: (indexName: string, keyPath: string) => void store.indexes.set(indexName, keyPath),
    };
    return api;
  }

  private request<T>(fn: () => T): FakeRequest<T> {
    if (!this.active || this.finished) throw new TransactionInactiveError("Transakcja nie jest już aktywna");
    const r = new FakeRequest<T>();
    const value = fn();
    this.pending++;
    setTimeout(() => {
      r.result = value;
      this.pending--;
      // Aktywna tylko na czas synchronicznej obsługi zdarzenia (zachowanie starszego WebKit).
      this.active = true;
      try {
        r.onsuccess?.({ target: r });
      } finally {
        this.active = false;
      }
      this.maybeCommit();
    }, 0);
    return r;
  }

  private maybeCommit(): void {
    setTimeout(() => {
      if (this.finished || this.active || this.pending > 0) return;
      this.finished = true;
      this.oncomplete?.();
    }, 0);
  }
}

class FakeDatabase {
  readonly stores = new Map<string, FakeStore>();
  version = 0;
  readonly objectStoreNames = { contains: (n: string) => this.stores.has(n) };
  createObjectStore(name: string, o: { keyPath: string }) {
    const s = new FakeStore(o.keyPath);
    this.stores.set(name, s);
    return { createIndex: (indexName: string, keyPath: string) => void s.indexes.set(indexName, keyPath) };
  }
  transaction(names: string | string[], mode = "readonly") {
    return new FakeTransaction(this, Array.isArray(names) ? names : [names], mode);
  }
  close(): void {}
}

export class FakeIndexedDB {
  readonly dbs = new Map<string, FakeDatabase>();
  open(name: string, version: number) {
    const r = new FakeRequest<FakeDatabase>();
    setTimeout(() => {
      let db = this.dbs.get(name);
      if (!db) {
        db = new FakeDatabase();
        this.dbs.set(name, db);
      }
      r.result = db;
      if (version > db.version) {
        db.version = version;
        r.onupgradeneeded?.({ target: r });
      }
      r.onsuccess?.({ target: r });
    }, 0);
    return r;
  }
}

export function installFakeIndexedDB(): FakeIndexedDB {
  const f = new FakeIndexedDB();
  (globalThis as any).indexedDB = f;
  return f;
}
