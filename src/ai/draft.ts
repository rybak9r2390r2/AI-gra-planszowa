// Szkic na Ekranie Weryfikacji: gra albo nakładka + ai_audit. Wszystkie operacje są niemutujące
// i nie zależą od DOM (testowane w Node). Zapis zawsze przechodzi przez sanityzację silnika.
import { composeManifest, sanitizeManifest, sanitizePatch } from "../engine/index.ts";
import type { GameManifest, ModuleName, Row, RulePatch, TieBreaker } from "../engine/index.ts";
import { EMPTY_AUDIT, MODULE_DOCS } from "./contract.ts";
import type { AiAudit } from "./contract.ts";
import { SUB_PARAMS_KEY } from "./fields.ts";

export interface GameDraft {
  kind: "game";
  manifest: GameManifest;
  audit: AiAudit;
  warnings: string[];
  /** game_id edytowanego szablonu (null = nowa gra). */
  editing_id: string | null;
  source: "ai" | "manual";
}

export interface PatchDraft {
  kind: "patch";
  patch: RulePatch;
  base: GameManifest;
  audit: AiAudit;
  warnings: string[];
  editing_id: string | null;
  source: "ai" | "manual";
}

export type Draft = GameDraft | PatchDraft;

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Adres listy wierszy w szkicu: wiersze gry, dodawane lub podmieniane przez nakładkę. */
export type RowList = "rows" | "add_rows" | "replace_row";

export function rowsOf(d: Draft, list: RowList): Row[] {
  if (d.kind === "game") return d.manifest.rows;
  if (list === "add_rows") return (d.patch.operations.add_rows ?? []).map((a) => a.row);
  if (list === "replace_row") return (d.patch.operations.replace_row ?? []).map((a) => a.row);
  return [];
}

/** Zastępuje listę wierszy, zachowując dane operacji (after_row_id / row_id) po indeksie. */
function withRows(d: Draft, list: RowList, rows: Row[], meta?: (string | null)[]): Draft {
  if (d.kind === "game") return { ...d, manifest: { ...d.manifest, rows } };
  const ops = { ...d.patch.operations };
  if (list === "add_rows") {
    const prev = ops.add_rows ?? [];
    ops.add_rows = rows.map((row, i) => ({ after_row_id: meta ? (meta[i] ?? null) : (prev[i]?.after_row_id ?? null), row }));
    if (!ops.add_rows.length) delete ops.add_rows;
  } else if (list === "replace_row") {
    const prev = ops.replace_row ?? [];
    ops.replace_row = rows.map((row, i) => ({ row_id: (meta ? meta[i] : prev[i]?.row_id) ?? row.id, row: { ...row, id: (meta ? meta[i] : prev[i]?.row_id) ?? row.id } }));
    if (!ops.replace_row.length) delete ops.replace_row;
  }
  return { ...d, patch: { ...d.patch, operations: ops } };
}

function opMeta(d: Draft, list: RowList): (string | null)[] | undefined {
  if (d.kind !== "patch") return undefined;
  if (list === "add_rows") return (d.patch.operations.add_rows ?? []).map((a) => a.after_row_id);
  if (list === "replace_row") return (d.patch.operations.replace_row ?? []).map((a) => a.row_id);
  return undefined;
}

export function moveRow(d: Draft, list: RowList, index: number, delta: -1 | 1): Draft {
  const rows = rowsOf(d, list).slice();
  const meta = opMeta(d, list)?.slice();
  const j = index + delta;
  if (index < 0 || j < 0 || j >= rows.length) return d;
  [rows[index], rows[j]] = [rows[j], rows[index]];
  if (meta) [meta[index], meta[j]] = [meta[j], meta[index]];
  return withRows(d, list, rows, meta);
}

export function removeRow(d: Draft, list: RowList, index: number): Draft {
  const rows = rowsOf(d, list).filter((_, i) => i !== index);
  const meta = opMeta(d, list)?.filter((_, i) => i !== index);
  let out = withRows(d, list, rows, meta);
  // Kryterium remisu wskazujące usunięty wiersz przechodzi na ręczny wpis.
  const removed = rowsOf(d, list)[index]?.id;
  if (out.kind === "game" && removed) {
    out = setTieBreakers(out, out.manifest.rules.tie_breakers.map((t) => (t.source_row_id === removed ? stripSource(t) : t)));
  }
  return out;
}

function stripSource(t: TieBreaker): TieBreaker {
  const { source_row_id: _a, source_value: _b, ...rest } = t;
  return rest;
}

export function defaultParams(module: ModuleName): Record<string, any> {
  return clone(MODULE_DOCS.find((m) => m.name === module)?.example ?? {});
}

function uniqueId(base: string, taken: Set<string>): string {
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  return id;
}

export function allRowIds(d: Draft): Set<string> {
  if (d.kind === "game") return new Set(d.manifest.rows.map((r) => r.id));
  return new Set([...d.base.rows.map((r) => r.id), ...rowsOf(d, "add_rows").map((r) => r.id)]);
}

export function addRow(d: Draft, list: RowList, module: ModuleName = "direct_sum", targetRowId?: string): Draft {
  const rows = rowsOf(d, list);
  const meta = opMeta(d, list);
  if (list === "replace_row") {
    if (d.kind !== "patch" || !targetRowId) return d;
    const orig = d.base.rows.find((r) => r.id === targetRowId);
    if (!orig || meta?.includes(targetRowId)) return d;
    return withRows(d, list, [...rows, clone(orig)], [...(meta ?? []), targetRowId]);
  }
  const id = uniqueId("nowy_wiersz", allRowIds(d));
  const row: Row = { id, label: "Nowa kategoria", module, params: defaultParams(module) };
  const lastAfter = list === "add_rows" ? (rows.length ? rows[rows.length - 1].id : (d.kind === "patch" ? (d.base.rows[d.base.rows.length - 1]?.id ?? null) : null)) : null;
  return withRows(d, list, [...rows, row], meta ? [...meta, lastAfter] : undefined);
}

export function updateRow(d: Draft, list: RowList, index: number, patch: Partial<Row>): Draft {
  const rows = rowsOf(d, list).slice();
  if (!rows[index]) return d;
  const old = rows[index];
  const next = { ...old, ...patch };
  for (const k of ["group", "hint"] as const) if (patch[k] !== undefined && !String(patch[k]).trim()) delete next[k];
  rows[index] = next;
  let out = withRows(d, list, rows);
  // Zmiana id: aktualizujemy odwołania (remisy, after_row_id, cytaty).
  if (patch.id && patch.id !== old.id) out = renameRefs(out, old.id, patch.id);
  return out;
}

function renameRefs(d: Draft, from: string, to: string): Draft {
  const audit = { ...d.audit, source_citations: d.audit.source_citations.map((c) => (c.row_id === from ? { ...c, row_id: to } : c)) };
  if (d.kind === "game") {
    const tbs = d.manifest.rules.tie_breakers.map((t) => (t.source_row_id === from ? { ...t, source_row_id: to } : t));
    return { ...d, audit, manifest: { ...d.manifest, rules: { ...d.manifest.rules, tie_breakers: tbs } } };
  }
  const add = (d.patch.operations.add_rows ?? []).map((a) => (a.after_row_id === from ? { ...a, after_row_id: to } : a));
  const ops = { ...d.patch.operations, ...(add.length ? { add_rows: add } : {}) };
  return { ...d, audit, patch: { ...d.patch, operations: ops } };
}

/** Zmiana modułu: nowe domyślne parametry (stare nie pasują do innego modułu). */
export function changeModule(d: Draft, list: RowList, index: number, module: ModuleName): Draft {
  const row = rowsOf(d, list)[index];
  if (!row || row.module === module) return d;
  return updateRow(d, list, index, { module, params: defaultParams(module) });
}

/**
 * Ustawia parametr wiersza. path: ["per"] albo ["sub_params", "per"] dla podmodułu rundy.
 * value undefined usuwa parametr.
 */
export function setParam(d: Draft, list: RowList, index: number, path: string[], value: unknown): Draft {
  const row = rowsOf(d, list)[index];
  if (!row || !path.length) return d;
  const params = clone(row.params);
  let target: Record<string, any> = params;
  for (const k of path.slice(0, -1)) {
    if (!target[k] || typeof target[k] !== "object") target[k] = {};
    target = target[k];
  }
  const key = path[path.length - 1];
  if (value === undefined) delete target[key];
  else target[key] = value;
  // Zmiana podmodułu rundy resetuje jego parametry.
  if (path.length === 1 && SUB_PARAMS_KEY[key]) {
    if (value === undefined) delete params[SUB_PARAMS_KEY[key]];
    else params[SUB_PARAMS_KEY[key]] = defaultParams(value as ModuleName);
  }
  // Pola wzajemnie wykluczające się.
  if (row.module === "majority_ranking" && path.length === 1) {
    if (key === "rewards_by_players" && value !== undefined) delete params.rewards;
    if (key === "rewards" && value !== undefined) delete params.rewards_by_players;
  }
  return updateRow(d, list, index, { params });
}

export function setAfterRow(d: PatchDraft, index: number, after: string | null): PatchDraft {
  const add = (d.patch.operations.add_rows ?? []).map((a, i) => (i === index ? { ...a, after_row_id: after } : a));
  return { ...d, patch: { ...d.patch, operations: { ...d.patch.operations, add_rows: add } } };
}

export function toggleRemoveRow(d: PatchDraft, rowId: string): PatchDraft {
  const cur = d.patch.operations.remove_row ?? [];
  const next = cur.includes(rowId) ? cur.filter((x) => x !== rowId) : [...cur, rowId];
  const ops: RulePatch["operations"] = { ...d.patch.operations, remove_row: next };
  if (!next.length) delete ops.remove_row;
  return { ...d, patch: { ...d.patch, operations: ops } };
}

// ---------- metadane i remisy ----------

export function setMeta(d: GameDraft, patch: Partial<GameManifest["meta"]>): GameDraft {
  return { ...d, manifest: { ...d.manifest, meta: { ...d.manifest.meta, ...patch } } };
}

export function setRules(d: GameDraft, patch: Partial<GameManifest["rules"]>): GameDraft {
  const rules = { ...d.manifest.rules, ...patch };
  for (const k of ["global_min_score", "global_max_score"] as const) if (k in patch && patch[k] === undefined) delete (rules as Record<string, unknown>)[k];
  return { ...d, manifest: { ...d.manifest, rules } };
}

export function setTieBreakers(d: GameDraft, tbs: TieBreaker[]): GameDraft {
  return setRules(d, { tie_breakers: tbs });
}

export function addTieBreaker(d: GameDraft): GameDraft {
  const ids = new Set(d.manifest.rules.tie_breakers.map((t) => t.id));
  const id = uniqueId("remis", ids);
  return setTieBreakers(d, [...d.manifest.rules.tie_breakers, { id, label: "Nowe kryterium", direction: "highest" }]);
}

export function updateTieBreaker(d: GameDraft, index: number, patch: Partial<TieBreaker>): GameDraft {
  const list = d.manifest.rules.tie_breakers.map((t, i) => {
    if (i !== index) return t;
    let next: TieBreaker = { ...t, ...patch };
    if ("source_row_id" in patch && !patch.source_row_id) next = stripSource(next);
    if ("source_value" in patch && (!patch.source_value || patch.source_value === "points")) delete next.source_value;
    return next;
  });
  return setTieBreakers(d, list);
}

export function moveTieBreaker(d: GameDraft, index: number, delta: -1 | 1): GameDraft {
  const list = d.manifest.rules.tie_breakers.slice();
  const j = index + delta;
  if (j < 0 || j >= list.length) return d;
  [list[index], list[j]] = [list[j], list[index]];
  return setTieBreakers(d, list);
}

export function removeTieBreaker(d: GameDraft, index: number): GameDraft {
  return setTieBreakers(d, d.manifest.rules.tie_breakers.filter((_, i) => i !== index));
}

export function setPatchFields(d: PatchDraft, patch: Partial<Omit<RulePatch, "operations" | "target_game_id">>): PatchDraft {
  return { ...d, patch: { ...d.patch, ...patch } };
}

export function setPatchOps(d: PatchDraft, patch: Partial<RulePatch["operations"]>): PatchDraft {
  const ops = { ...d.patch.operations, ...patch };
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (ops as any)[k];
  return { ...d, patch: { ...d.patch, operations: ops } };
}

// ---------- tworzenie, surowy JSON, zapis ----------

export function newGameDraft(manifest: GameManifest, audit: AiAudit = EMPTY_AUDIT, warnings: string[] = [], editing_id: string | null = null, source: Draft["source"] = "ai"): GameDraft {
  return { kind: "game", manifest: clone(manifest), audit: clone(audit), warnings: [...warnings], editing_id, source };
}

export function newPatchDraft(patch: RulePatch, base: GameManifest, audit: AiAudit = EMPTY_AUDIT, warnings: string[] = [], editing_id: string | null = null, source: Draft["source"] = "ai"): PatchDraft {
  return { kind: "patch", patch: clone(patch), base: clone(base), audit: clone(audit), warnings: [...warnings], editing_id, source };
}

export function draftJson(d: Draft): string {
  return JSON.stringify(d.kind === "game" ? d.manifest : d.patch, null, 2);
}

/** Zastępuje treść szkicu ręcznie poprawionym JSON-em (po sanityzacji). */
export function applyJson(d: Draft, text: string): Draft {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`Błąd składni JSON: ${(e as Error).message}`);
  }
  if (d.kind === "game") {
    const { manifest, warnings } = sanitizeManifest(raw);
    return { ...d, manifest, warnings };
  }
  const { patch, warnings } = sanitizePatch(raw, d.base);
  return { ...d, patch, warnings };
}

export interface FinalGame {
  kind: "game";
  manifest: GameManifest;
  warnings: string[];
}
export interface FinalPatch {
  kind: "patch";
  patch: RulePatch;
  composed: GameManifest;
  warnings: string[];
}

/** Ostateczna walidacja przed zapisem. Rzuca, gdy szkicu nie da się zapisać. */
export function finalizeDraft(d: Draft): FinalGame | FinalPatch {
  if (d.kind === "game") {
    const { manifest, warnings } = sanitizeManifest(d.manifest);
    if (!manifest.rows.length) throw new Error("Gra musi mieć co najmniej jeden wiersz punktacji.");
    return { kind: "game", manifest, warnings };
  }
  const { patch, warnings } = sanitizePatch(d.patch, d.base);
  const composed = composeManifest(d.base, [patch]);
  return { kind: "patch", patch, composed, warnings };
}

/** Podgląd: manifest, który zobaczą gracze (dla nakładki: po nałożeniu na grę bazową). */
export function previewManifest(d: Draft): GameManifest | null {
  try {
    return d.kind === "game" ? sanitizeManifest(d.manifest).manifest : composeManifest(d.base, [sanitizePatch(d.patch, d.base).patch]);
  } catch {
    return null;
  }
}

export function citationsFor(d: Draft, rowId: string) {
  return d.audit.source_citations.filter((c) => c.row_id === rowId);
}
