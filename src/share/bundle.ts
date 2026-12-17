// Paczki do udostępniania i kopii zapasowej (.json / link) oraz plan scalania (Merge).
// Klucz API i szkice są twardo wykluczone. Wszystko przechodzi przez sanityzację silnika.
import { sanitizeManifest, sanitizePatch } from "../engine/index.ts";
import type { GameManifest, RulePatch } from "../engine/index.ts";

export const BUNDLE_FORMAT = "kalkulator-punktow";
export const BUNDLE_VERSION = 1;

/** Rekord partii w kopii zapasowej (MatchRecord z aplikacji; walidowany lekko). */
export interface MatchLike {
  match_id: string;
  game_id: string;
  status: string;
  updated_at: string;
  players: { id: string; name: string }[];
  manifest_snapshot: GameManifest;
  date?: string;
}

export interface Bundle {
  format: typeof BUNDLE_FORMAT;
  version: number;
  kind: "game" | "backup";
  created_at: string;
  games: GameManifest[];
  patches: RulePatch[];
  matches?: MatchLike[];
  players?: { id: string; name: string; last_used: string }[];
  /** Tylko bezpieczne ustawienia (motyw, widok...). Nigdy klucz API. */
  settings?: Record<string, unknown>;
  /** Paczka „Tylko punktacja” (link/QR): bez Asystenta Rozgrywki; import zachowuje lokalny Asystent. */
  score_only?: boolean;
}

/** Klucze, które nigdy nie mogą opuścić urządzenia (sprawdzane rekurencyjnie). */
const SECRET_KEY = /api[_-]?key|secret|token|password/i;

export function stripSecrets<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripSecrets) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (!SECRET_KEY.test(k)) out[k] = stripSecrets(v);
    return out as T;
  }
  return value;
}

const SAFE_SETTINGS = ["view_mode", "no_spoilers", "wake_lock", "theme"];

/** Usuwa Asystenta Rozgrywki (flow i Przewodnik) z gry i nakładek: „Tylko punktacja” (krótszy link i kod QR). */
export function withoutFlow(game: GameManifest, patches: RulePatch[]): { game: GameManifest; patches: RulePatch[] } {
  return { game: leanGame(game), patches: patches.map(leanPatch) };
}

function leanGame(game: GameManifest): GameManifest {
  const { flow: _flow, guide: _guide, ...g } = game;
  return g;
}

function leanPatch(p: RulePatch): RulePatch {
  if (!p.operations.flow && !p.operations.guide) return p;
  const { flow: _f, guide: _g, ...ops } = p.operations;
  return { ...p, operations: ops };
}

export function gameBundle(game: GameManifest, patches: RulePatch[], now = new Date(), o: { scoreOnly?: boolean } = {}): Bundle {
  const src = o.scoreOnly ? withoutFlow(game, patches) : { game, patches };
  return stripSecrets({
    format: BUNDLE_FORMAT,
    version: BUNDLE_VERSION,
    kind: "game",
    created_at: now.toISOString(),
    games: [src.game],
    patches: src.patches.filter((p) => p.target_game_id === game.meta.game_id),
    ...(o.scoreOnly ? { score_only: true } : {}),
  });
}

export interface BackupSource {
  games: GameManifest[];
  patches: RulePatch[];
  matches: MatchLike[];
  players: { id: string; name: string; last_used: string }[];
  settings: Record<string, unknown>;
}

export function backupBundle(src: BackupSource, now = new Date()): Bundle {
  const settings: Record<string, unknown> = {};
  for (const k of SAFE_SETTINGS) if (k in src.settings) settings[k] = src.settings[k];
  return stripSecrets({
    format: BUNDLE_FORMAT,
    version: BUNDLE_VERSION,
    kind: "backup",
    created_at: now.toISOString(),
    games: src.games,
    patches: src.patches,
    matches: src.matches,
    players: src.players,
    settings,
  });
}

export interface ParsedBundle {
  bundle: Bundle;
  warnings: string[];
}

function isMatch(m: any): m is MatchLike {
  return (
    m && typeof m === "object" && typeof m.match_id === "string" && typeof m.game_id === "string" &&
    Array.isArray(m.players) && m.players.every((p: any) => p && typeof p.id === "string" && typeof p.name === "string") &&
    m.manifest_snapshot && typeof m.manifest_snapshot === "object" && m.inputs && typeof m.inputs === "object"
  );
}

/** Walidacja paczki z pliku lub linku. Gry i nakładki przechodzą przez sanitizeManifest / sanitizePatch. */
export function parseBundle(raw: unknown): ParsedBundle {
  if (!raw || typeof raw !== "object") throw new Error("Plik nie zawiera danych kalkulatora.");
  const r = stripSecrets(raw) as Record<string, any>;
  const warnings: string[] = [];
  // Pojedynczy manifest gry (np. zapisany ręcznie) też przyjmujemy.
  if (r.format !== BUNDLE_FORMAT) {
    if (r.meta && Array.isArray(r.rows)) {
      const { manifest, warnings: w } = sanitizeManifest(r);
      return { bundle: { format: BUNDLE_FORMAT, version: BUNDLE_VERSION, kind: "game", created_at: new Date().toISOString(), games: [manifest], patches: [] }, warnings: w };
    }
    throw new Error("To nie jest plik kalkulatora punktów.");
  }
  if (typeof r.version !== "number" || r.version > BUNDLE_VERSION) throw new Error("Plik pochodzi z nowszej wersji aplikacji. Zaktualizuj aplikację.");

  const games: GameManifest[] = [];
  for (const g of Array.isArray(r.games) ? r.games : []) {
    try {
      const { manifest, warnings: w } = sanitizeManifest(g);
      if (!manifest.rows.length) {
        warnings.push(`Pominięto grę „${manifest.meta.title}” bez wierszy punktacji.`);
        continue;
      }
      warnings.push(...w.map((x) => `${manifest.meta.title}: ${x}`));
      games.push(manifest);
    } catch {
      warnings.push("Pominięto nieprawidłową grę.");
    }
  }
  const byId = new Map(games.map((g) => [g.meta.game_id, g]));
  const patches: RulePatch[] = [];
  for (const p of Array.isArray(r.patches) ? r.patches : []) {
    try {
      const base = byId.get(p?.target_game_id);
      const { patch, warnings: w } = sanitizePatch(p, base);
      warnings.push(...w.map((x) => `${patch.title}: ${x}`));
      patches.push(patch);
    } catch {
      warnings.push("Pominięto nieprawidłową nakładkę.");
    }
  }
  const bundle: Bundle = { format: BUNDLE_FORMAT, version: BUNDLE_VERSION, kind: r.kind === "backup" ? "backup" : "game", created_at: String(r.created_at ?? ""), games, patches };
  if (r.score_only === true) bundle.score_only = true;
  if (Array.isArray(r.matches)) {
    bundle.matches = [];
    const seen = new Set<string>();
    for (const m of r.matches) {
      if (!isMatch(m)) {
        warnings.push("Pominięto nieprawidłowy zapis partii.");
        continue;
      }
      if (seen.has(m.match_id)) {
        warnings.push("Pominięto zdublowany zapis partii.");
        continue;
      }
      seen.add(m.match_id);
      const fs = (m as any).flow_state;
      if (fs !== undefined && !(fs && typeof fs === "object" && Array.isArray(fs.events) && fs.events.every((e: any) => e && typeof e.type === "string"))) {
        warnings.push("Pominięto uszkodzony zapis Asystenta Rozgrywki w partii (wyniki zostają).");
        delete (m as any).flow_state;
      }
      const gs = (m as any).guide_state;
      if (gs !== undefined && !(gs && typeof gs === "object" && typeof gs.currentStepId === "string" && Array.isArray(gs.completedStepIds))) {
        warnings.push("Pominięto uszkodzony zapis Przewodnika w partii (wyniki zostają).");
        delete (m as any).guide_state;
      }
      bundle.matches.push({ ...m, manifest_snapshot: sanitizeManifest(m.manifest_snapshot).manifest });
    }
  }
  if (Array.isArray(r.players)) {
    bundle.players = r.players
      .filter((p: any) => p && typeof p.name === "string" && p.name.trim())
      .map((p: any) => ({ id: String(p.id ?? `pl_${p.name.toLowerCase()}`), name: p.name.trim().slice(0, 24), last_used: String(p.last_used ?? "") }));
  }
  if (r.settings && typeof r.settings === "object") {
    bundle.settings = {};
    for (const k of SAFE_SETTINGS) if (k in r.settings) bundle.settings[k] = r.settings[k];
  }
  return { bundle, warnings };
}

// ---------- scalanie ----------

export type ItemKind = "game" | "patch" | "match" | "player";
export type ItemStatus = "new" | "identical" | "conflict";
export type Decision = "skip" | "overwrite";

export interface MergeItem {
  kind: ItemKind;
  id: string;
  title: string;
  status: ItemStatus;
  /** Domyślnie: nowe = dodaj; identyczne = pomiń; konflikt = pomiń (użytkownik może wybrać nadpisanie). */
  decision: Decision | "add";
  detail?: string;
}

export interface Existing {
  games: GameManifest[];
  patches: RulePatch[];
  matches: MatchLike[];
  players: { id: string; name: string }[];
}

/** Porównanie niezależne od kolejności kluczy obiektów. */
export function sameJson(a: unknown, b: unknown): boolean {
  const norm = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(norm) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => p.localeCompare(q)).map(([k, v]) => [k, norm(v)])) : x;
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** Lokalne wersje do porównania przechodzą tę samą normalizację co import (domyślne parametry itp.). */
function normGame(g: GameManifest | undefined): GameManifest | undefined {
  if (!g) return undefined;
  try {
    return sanitizeManifest(g).manifest;
  } catch {
    return g;
  }
}

function normPatch(p: RulePatch | undefined, base: GameManifest | undefined): RulePatch | undefined {
  if (!p) return undefined;
  try {
    return sanitizePatch(p, base).patch;
  } catch {
    return p;
  }
}

/** Lokalna wersja, z którą porównujemy: przy paczce „Tylko punktacja” bez Asystenta (zostaje lokalny). */
function comparable<T extends GameManifest | RulePatch>(x: T | undefined, scoreOnly: boolean | undefined): T | undefined {
  if (!x || !scoreOnly) return x;
  return ("meta" in x ? leanGame(x as GameManifest) : leanPatch(x as RulePatch)) as T;
}

export function planMerge(bundle: Bundle, ex: Existing): MergeItem[] {
  const items: MergeItem[] = [];
  const push = (kind: ItemKind, id: string, title: string, mine: unknown, theirs: unknown, detail?: string) => {
    const status: ItemStatus = mine === undefined ? "new" : sameJson(mine, theirs) ? "identical" : "conflict";
    items.push({ kind, id, title, status, decision: status === "new" ? "add" : "skip", ...(detail ? { detail } : {}) });
  };
  for (const g of bundle.games) push("game", g.meta.game_id, g.meta.title, normGame(comparable(ex.games.find((x) => x.meta.game_id === g.meta.game_id), bundle.score_only)), g);
  for (const p of bundle.patches) {
    const gameTitle = bundle.games.find((g) => g.meta.game_id === p.target_game_id)?.meta.title ?? ex.games.find((g) => g.meta.game_id === p.target_game_id)?.meta.title ?? p.target_game_id;
    const base = ex.games.find((g) => g.meta.game_id === p.target_game_id) ?? bundle.games.find((g) => g.meta.game_id === p.target_game_id);
    push("patch", p.patch_id, p.title, normPatch(comparable(ex.patches.find((x) => x.patch_id === p.patch_id), bundle.score_only), base), p, gameTitle);
  }
  for (const m of bundle.matches ?? []) {
    const found = ex.matches.find((x) => x.match_id === m.match_id);
    const mine = found ? { ...found, manifest_snapshot: normGame(found.manifest_snapshot) } : undefined;
    // Nowsza wersja tej samej partii to konflikt; identyczna = pomijana.
    push("match", m.match_id, `${m.manifest_snapshot.meta.title} · ${String(m.date ?? m.updated_at).slice(0, 10)}`, mine, m, m.players.map((p) => p.name).join(", "));
  }
  for (const p of bundle.players ?? []) {
    const mine = ex.players.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
    // Gracz o tym samym imieniu to ta sama osoba: zawsze „identyczny”.
    items.push({ kind: "player", id: p.id, title: p.name, status: mine ? "identical" : "new", decision: mine ? "skip" : "add" });
  }
  return items;
}

export function setDecision(items: MergeItem[], kind: ItemKind, id: string, decision: Decision): MergeItem[] {
  return items.map((i) => (i.kind === kind && i.id === id && i.status === "conflict" ? { ...i, decision } : i));
}

export function setAllConflicts(items: MergeItem[], decision: Decision): MergeItem[] {
  return items.map((i) => (i.status === "conflict" ? { ...i, decision } : i));
}

export interface MergeResult {
  games: GameManifest[];
  patches: RulePatch[];
  matches: MatchLike[];
  players: { id: string; name: string; last_used: string }[];
  /** Nakładki pominięte, bo ich gra bazowa nie istnieje ani w paczce, ani lokalnie. */
  orphans: string[];
  summary: { added: number; overwritten: number; skipped: number };
}

/** Co zapisać do IndexedDB według planu. */
export function applyMerge(bundle: Bundle, items: MergeItem[], ex: Existing): MergeResult {
  const take = (kind: ItemKind, id: string) => {
    const it = items.find((i) => i.kind === kind && i.id === id);
    return !!it && (it.decision === "add" || it.decision === "overwrite");
  };
  // Paczka „Tylko punktacja” nie kasuje lokalnego Asystenta (flow) ani Przewodnika (guide).
  const keepFlow = <T extends GameManifest | RulePatch>(incoming: T, local: T | undefined): T => {
    if (!bundle.score_only || !local) return incoming;
    if ("meta" in incoming) {
      const { flow, guide } = local as GameManifest;
      return { ...incoming, ...(flow ? { flow } : {}), ...(guide ? { guide } : {}) } as T;
    }
    const { flow, guide } = (local as RulePatch).operations;
    if (!flow && !guide) return incoming;
    return { ...incoming, operations: { ...(incoming as RulePatch).operations, ...(flow ? { flow } : {}), ...(guide ? { guide } : {}) } } as T;
  };
  const games = bundle.games.filter((g) => take("game", g.meta.game_id)).map((g) => keepFlow(g, ex.games.find((x) => x.meta.game_id === g.meta.game_id)));
  const knownGames = new Set([...ex.games.map((g) => g.meta.game_id), ...games.map((g) => g.meta.game_id)]);
  const orphans: string[] = [];
  const patches = bundle.patches
    .filter((p) => {
      if (!take("patch", p.patch_id)) return false;
      if (!knownGames.has(p.target_game_id)) {
        orphans.push(p.title);
        return false;
      }
      return true;
    })
    .map((p) => keepFlow(p, ex.patches.find((x) => x.patch_id === p.patch_id)));
  const matches = (bundle.matches ?? []).filter((m) => take("match", m.match_id));
  const players = (bundle.players ?? []).filter((p) => take("player", p.id));
  const summary = { added: 0, overwritten: 0, skipped: 0 };
  for (const i of items) {
    const taken = i.decision === "add" || i.decision === "overwrite";
    if (i.kind === "patch" && taken && orphans.includes(i.title)) summary.skipped++;
    else if (i.decision === "add") summary.added++;
    else if (i.decision === "overwrite") summary.overwritten++;
    else summary.skipped++;
  }
  return { games, patches, matches, players, orphans, summary };
}

export function bundleFileName(b: Bundle, now = new Date()): string {
  const d = now.toISOString().slice(0, 10);
  if (b.kind === "backup") return `kalkulator-kopia-${d}.json`;
  return `${b.games[0]?.meta.game_id ?? "gra"}-${d}.json`;
}
