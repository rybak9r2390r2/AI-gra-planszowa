// Warstwa pamięci lokalnej: IndexedDB z 5 tabelami (manifests, patches, matches, players, settings).
import type { GameManifest, RulePatch } from "../engine/index.ts";
import type { Draft } from "../ai/draft.ts";
import { DEFAULT_GEMINI_MODEL } from "../ai/gemini.ts";
import { STARTER_GAMES, STARTER_PATCHES } from "../games/templates.ts";
import type { MatchRecord } from "./match.ts";

const DB_NAME = "kalkulator-punktow";
const DB_VERSION = 1;
/** Podnieś, gdy zmieniają się szablony startowe: zaktualizuje rekordy pochodzące z pakietu. */
export const STARTER_PACK_VERSION = 8;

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
  /** Asystent Rozgrywki: „Uczę się zasad” (kroki przy akcjach) albo „Znam zasady” (same przyciski). */
  assistant_learning: boolean;
  /** Asystent: lektor czyta turę i przypomnienia (speechSynthesis). */
  assistant_voice_out: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  view_mode: "step",
  no_spoilers: false,
  wake_lock: true,
  theme: "dark",
  starter_pack_version: 0,
  assistant_learning: true,
  assistant_voice_out: false,
};

/** Ustawienia AI trzymane w osobnym rekordzie tabeli settings, żeby łatwo je wykluczyć z eksportu. */
export interface AiSettings {
  gemini_api_key: string;
  gemini_model: string;
  /** Oszczędny tryb: wyłącza / ogranicza „myślenie” modelu (tańsza czysta ekstrakcja). */
  economy_mode: boolean;
}
export const DEFAULT_AI_SETTINGS: AiSettings = { gemini_api_key: "", gemini_model: DEFAULT_GEMINI_MODEL, economy_mode: true };

/** Rekordy tabeli settings, które nigdy nie trafiają do eksportu (klucze API, szkice). */
export const SECRET_SETTINGS_KEYS = ["ai", "draft"] as const;

/** Filtr dla przyszłego eksportu .json/QR: zostawia tylko rekordy bezpieczne do udostępnienia. */
export function exportableSettings<T extends { key: string }>(records: T[]): T[] {
  return records.filter((r) => !(SECRET_SETTINGS_KEYS as readonly string[]).includes(r.key));
}

export interface GameInfo {
  origin: Origin;
  /** Czy w pakiecie startowym istnieje oryginał o tym id (można przywrócić). */
  has_starter: boolean;
}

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
    // Najpierw odczyt (osobne transakcje), potem jedna transakcja zapisu z samymi put().
    // W transakcji readwrite nie ma żadnego await: Safari/WebKit zamyka nieaktywną transakcję
    // (TransactionInactiveError), gdy kod czeka na coś między żądaniami.
    const [games, patches] = await Promise.all([this.all<ManifestRecord>("manifests"), this.all<PatchRecord>("patches")]);
    const userGames = new Set(games.filter((r) => r.origin === "user").map((r) => r.id));
    const userPatches = new Set(patches.filter((r) => r.origin === "user").map((r) => r.id));
    const tx = this.db.transaction(["manifests", "patches", "settings"], "readwrite");
    const ms = tx.objectStore("manifests");
    const ps = tx.objectStore("patches");
    for (const m of STARTER_GAMES) if (!userGames.has(m.meta.game_id)) ms.put({ id: m.meta.game_id, origin: "starter", manifest: m });
    for (const p of STARTER_PATCHES) if (!userPatches.has(p.patch_id)) ps.put({ id: p.patch_id, origin: "starter", patch: p });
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

  async gameInfo(id: string): Promise<GameInfo | undefined> {
    const r = (await req(this.db.transaction("manifests").objectStore("manifests").get(id))) as ManifestRecord | undefined;
    if (!r) return undefined;
    return { origin: r.origin, has_starter: STARTER_GAMES.some((g) => g.meta.game_id === id) };
  }

  async patchInfo(id: string): Promise<GameInfo | undefined> {
    const r = (await req(this.db.transaction("patches").objectStore("patches").get(id))) as PatchRecord | undefined;
    if (!r) return undefined;
    return { origin: r.origin, has_starter: STARTER_PATCHES.some((p) => p.patch_id === id) };
  }

  async getPatch(id: string): Promise<RulePatch | undefined> {
    const r = (await req(this.db.transaction("patches").objectStore("patches").get(id))) as PatchRecord | undefined;
    return r?.patch;
  }

  async hasGame(id: string): Promise<boolean> {
    return (await req(this.db.transaction("manifests").objectStore("manifests").count(id))) > 0;
  }

  async hasPatch(id: string): Promise<boolean> {
    return (await req(this.db.transaction("patches").objectStore("patches").count(id))) > 0;
  }

  /** Zapis własnego szablonu (także poprawionej gry z pakietu: pakiet jej już nie nadpisze). */
  async saveGame(m: GameManifest): Promise<void> {
    await this.put("manifests", { id: m.meta.game_id, origin: "user", manifest: m });
  }

  async savePatch(p: RulePatch): Promise<void> {
    await this.put("patches", { id: p.patch_id, origin: "user", patch: p });
  }

  /**
   * Usuwa własną grę razem z jej własnymi nakładkami. Gra z pakietu startowego wraca do oryginału
   * (jej nakładki zostają). Historia partii jest bezpieczna dzięki manifest_snapshot.
   */
  async deleteGame(id: string): Promise<"deleted" | "restored"> {
    const starter = STARTER_GAMES.find((g) => g.meta.game_id === id);
    const patches = (await this.patchesFor(id)).map((p) => p.patch_id);
    const tx = this.db.transaction(["manifests", "patches"], "readwrite");
    if (starter) {
      tx.objectStore("manifests").put({ id, origin: "starter", manifest: starter });
    } else {
      tx.objectStore("manifests").delete(id);
      for (const pid of patches) tx.objectStore("patches").delete(pid);
    }
    await done(tx);
    return starter ? "restored" : "deleted";
  }

  async deletePatch(id: string): Promise<"deleted" | "restored"> {
    const starter = STARTER_PATCHES.find((p) => p.patch_id === id);
    const tx = this.db.transaction("patches", "readwrite");
    if (starter) tx.objectStore("patches").put({ id, origin: "starter", patch: starter });
    else tx.objectStore("patches").delete(id);
    await done(tx);
    return starter ? "restored" : "deleted";
  }

  async listAllPatches(): Promise<RulePatch[]> {
    return (await this.all<PatchRecord>("patches")).map((r) => r.patch);
  }

  /** Zapis wyniku scalania (Merge) w jednej transakcji: wszystko albo nic. */
  async importMerged(r: { games: GameManifest[]; patches: RulePatch[]; matches: MatchRecord[]; players: { id: string; name: string; last_used: string }[] }): Promise<void> {
    const known = new Map((await this.listPlayers()).map((p) => [p.name.toLowerCase(), p]));
    const tx = this.db.transaction(["manifests", "patches", "matches", "players"], "readwrite");
    for (const g of r.games) tx.objectStore("manifests").put({ id: g.meta.game_id, origin: "user", manifest: g });
    for (const p of r.patches) tx.objectStore("patches").put({ id: p.patch_id, origin: "user", patch: p });
    for (const m of r.matches) tx.objectStore("matches").put(m);
    for (const p of r.players) {
      if (known.has(p.name.toLowerCase())) continue;
      tx.objectStore("players").put({ id: p.id, name: p.name, last_used: p.last_used || new Date().toISOString() });
    }
    await done(tx);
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

  // ---------- AI (tylko lokalnie, poza eksportem) ----------

  async getAiSettings(): Promise<AiSettings> {
    const r = (await req(this.db.transaction("settings").objectStore("settings").get("ai"))) as { value: Partial<AiSettings> } | undefined;
    return { ...DEFAULT_AI_SETTINGS, ...(r?.value ?? {}) };
  }

  async saveAiSettings(s: AiSettings): Promise<void> {
    await this.put("settings", { key: "ai", value: s });
  }

  /** Szkic z Ekranu Weryfikacji przetrwa przeładowanie strony. */
  async getDraft(): Promise<Draft | null> {
    const r = (await req(this.db.transaction("settings").objectStore("settings").get("draft"))) as { value: Draft | null } | undefined;
    return r?.value ?? null;
  }

  async saveDraft(d: Draft | null): Promise<void> {
    if (d) await this.put("settings", { key: "draft", value: d });
    else {
      const tx = this.db.transaction("settings", "readwrite");
      tx.objectStore("settings").delete("draft");
      await done(tx);
    }
  }

  /** Trwająca gra z Przewodnikiem (osobno dla każdej gry). Kształt sprawdza restoreGuide(). */
  async getGuide(id: string): Promise<unknown> {
    const r = (await req(this.db.transaction("settings").objectStore("settings").get(`guide:${id}`))) as { value: unknown } | undefined;
    return r?.value ?? null;
  }

  async saveGuide(id: string, value: unknown): Promise<void> {
    await this.put("settings", { key: `guide:${id}`, value });
  }

  /** Rekordy ustawień do eksportu (bez klucza API i szkicu). */
  async exportSettings(): Promise<{ key: string; value: unknown }[]> {
    return exportableSettings(await this.all<{ key: string; value: unknown }>("settings"));
  }
}
