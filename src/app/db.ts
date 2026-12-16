// Warstwa pamięci lokalnej: IndexedDB z 5 tabelami (manifests, patches, matches, players, settings).
import type { GameManifest, RulePatch } from "../engine/index.ts";
import { STARTER_GAMES, STARTER_PATCHES } from "../games/templates.ts";
import type { MatchRecord } from "./match.ts";

const DB_NAME = "kalkulator-punktow";
const DB_VERSION = 1;
/** Podnieś, gdy zmieniają się szablony startowe: zaktualizuje rekordy pochodzące z pakietu. */
export const STARTER_PACK_VERSION = 2;

export type Origin = "starter" | "user";
export interface ManifestRecord {
  id: string;
  origin: Origin;
  manifest: GameManifest;
}
export interface PatchRecord {
  id: string;
  origin: Origin;
  patch: RulePatch;
}
export interface PlayerRecord {
  id: string;
  name: string;
  last_used: string;
}
export interface Settings {
  view_mode: "step" | "table";
  no_spoilers: boolean;
  wake_lock: boolean;
  theme: "dark" | "light";
  starter_pack_version: number;
}
export const DEFAULT_SETTINGS: Settings = {
  view_mode: "step",
  no_spoilers: false,
  wake_lock: true,
  theme: "dark",
  starter_pack_version: 0,
};

type StoreName = "manifests" | "patches" | "matches" | "players" | "settings";

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Transakcja przerwana"));
  });
}

export class Db {
  private db: IDBDatabase;
  private constructor(db: IDBDatabase) {
    this.db = db;
  }

  static async open(): Promise<Db> {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("manifests")) db.createObjectStore("manifests", { keyPath: "id" });
      if (!db.objectStoreNames.contains("patches")) {
        db.createObjectStore("patches", { keyPath: "id" }).createIndex("by_game", "patch.target_game_id");
      }
      if (!db.objectStoreNames.contains("matches")) {
        db.createObjectStore("matches", { keyPath: "match_id" }).createIndex("by_status", "status");
      }
      if (!db.objectStoreNames.contains("players")) db.createObjectStore("players", { keyPath: "id" });
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
    };
    const db = new Db(await req(open));
    await db.seed();
    return db;
  }

  private async all<T>(store: StoreName): Promise<T[]> {
    return req(this.db.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
  }

  private async put(store: StoreName, value: unknown): Promise<void> {
    const tx = this.db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    await done(tx);
  }

  /** Wgrywa pakiet startowy. Nie nadpisuje gier, które użytkownik zapisał jako własne. */
  private async seed(): Promise<void> {
    const settings = await this.getSettings();
    if (settings.starter_pack_version >= STARTER_PACK_VERSION) return;
    const tx = this.db.transaction(["manifests", "patches", "settings"], "readwrite");
    const ms = tx.objectStore("manifests");
    const ps = tx.objectStore("patches");
    for (const m of STARTER_GAMES) {
      const existing = (await req(ms.get(m.meta.game_id))) as ManifestRecord | undefined;
      if (!existing || existing.origin === "starter") ms.put({ id: m.meta.game_id, origin: "starter", manifest: m });
    }
    for (const p of STARTER_PATCHES) {
      const existing = (await req(ps.get(p.patch_id))) as PatchRecord | undefined;
      if (!existing || existing.origin === "starter") ps.put({ id: p.patch_id, origin: "starter", patch: p });
    }
    tx.objectStore("settings").put({ key: "app", value: { ...settings, starter_pack_version: STARTER_PACK_VERSION } });
    await done(tx);
  }

  // ---------- gry i nakładki ----------

  async listGames(): Promise<GameManifest[]> {
    const list = await this.all<ManifestRecord>("manifests");
    return list.map((r) => r.manifest).sort((a, b) => a.meta.title.localeCompare(b.meta.title, "pl"));
  }

  async getGame(id: string): Promise<GameManifest | undefined> {
    const r = (await req(this.db.transaction("manifests").objectStore("manifests").get(id))) as ManifestRecord | undefined;
    return r?.manifest;
  }

  async patchesFor(gameId: string): Promise<RulePatch[]> {
    const idx = this.db.transaction("patches").objectStore("patches").index("by_game");
    const list = (await req(idx.getAll(gameId))) as PatchRecord[];
    return list.map((r) => r.patch).sort((a, b) => a.priority - b.priority || a.title.localeCompare(b.title, "pl"));
  }

  // ---------- partie ----------

  async saveMatch(m: MatchRecord): Promise<void> {
    await this.put("matches", m);
  }

  async getMatch(id: string): Promise<MatchRecord | undefined> {
    return req(this.db.transaction("matches").objectStore("matches").get(id)) as Promise<MatchRecord | undefined>;
  }

  async listMatches(): Promise<MatchRecord[]> {
    const list = await this.all<MatchRecord>("matches");
    return list.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async deleteMatch(id: string): Promise<void> {
    const tx = this.db.transaction("matches", "readwrite");
    tx.objectStore("matches").delete(id);
    await done(tx);
  }

  // ---------- stała ekipa graczy ----------

  async listPlayers(): Promise<PlayerRecord[]> {
    const list = await this.all<PlayerRecord>("players");
    return list.sort((a, b) => b.last_used.localeCompare(a.last_used));
  }

  async rememberPlayers(names: string[]): Promise<void> {
    const now = new Date().toISOString();
    const known = await this.listPlayers();
    const tx = this.db.transaction("players", "readwrite");
    const store = tx.objectStore("players");
    for (const name of names) {
      const hit = known.find((p) => p.name.toLowerCase() === name.toLowerCase());
      store.put({ id: hit?.id ?? `pl_${name.toLowerCase()}`, name, last_used: now });
    }
    await done(tx);
  }

  async forgetPlayer(id: string): Promise<void> {
    const tx = this.db.transaction("players", "readwrite");
    tx.objectStore("players").delete(id);
    await done(tx);
  }

  // ---------- ustawienia ----------

  async getSettings(): Promise<Settings> {
    const r = (await req(this.db.transaction("settings").objectStore("settings").get("app"))) as
      | { value: Partial<Settings> }
      | undefined;
    return { ...DEFAULT_SETTINGS, ...(r?.value ?? {}) };
  }

  async saveSettings(s: Settings): Promise<void> {
    await this.put("settings", { key: "app", value: s });
  }
}
