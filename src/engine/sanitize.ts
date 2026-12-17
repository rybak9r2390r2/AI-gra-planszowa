import { cloneJson } from "./clone.ts";
import { MODULE_NAMES } from "./types.ts";
import type { GameManifest, ModuleName, Row, RulePatch, TieBreaker } from "./types.ts";
import { composeManifest } from "./compose.ts";
import { sanitizeFlow, sanitizeFlowPatch } from "./sanitizeFlow.ts";
import { sanitizeGuide, sanitizeGuidePatch, unmatchedGuideExtensions } from "./sanitizeGuide.ts";

export interface SanitizeResult {
  manifest: GameManifest;
  warnings: string[];
  /** Pierwotne id wiersza z wejścia → id po sanityzacji (gdy się zmieniło lub zostało nadane). */
  id_map: Record<string, string>;
}

/**
 * Deterministyczny walidator wyjścia AI: naprawia to, co da się naprawić,
 * a resztę zgłasza w warnings. Nigdy nie rzuca na błędnych danych (rzuca tylko, gdy
 * wejście w ogóle nie jest obiektem).
 */
export function sanitizeManifest(input: unknown): SanitizeResult {
  if (!input || typeof input !== "object") throw new Error("Manifest musi być obiektem.");
  const raw = cloneJson(input) as any;
  const warnings: string[] = [];

  const meta = raw.meta ?? {};
  const players = meta.players ?? {};
  const rawMin = num(players.min);
  const rawMax = num(players.max);
  let pmin = rawMin !== undefined && rawMin >= 1 ? Math.floor(rawMin) : 1;
  let pmax = rawMax !== undefined && rawMax >= 1 ? Math.floor(rawMax) : Math.max(pmin, 4);
  if (pmax < pmin) {
    warnings.push("Zakres graczy był odwrócony, zamieniono min z max.");
    [pmin, pmax] = [pmax, pmin];
  }

  const rules = raw.rules ?? {};
  const win = rules.win_condition === "lowest" ? "lowest" : "highest";
  if (rules.win_condition !== undefined && rules.win_condition !== win && rules.win_condition !== "highest") {
    warnings.push(`Nieznany warunek zwycięstwa „${rules.win_condition}”, użyto „highest”.`);
  }

  const usedIds = new Set<string>();
  const rows: Row[] = [];
  const id_map: Record<string, string> = {};
  for (const r of Array.isArray(raw.rows) ? raw.rows : []) {
    const row = sanitizeRow(r, usedIds, warnings);
    if (!row) continue;
    const original = typeof r?.id === "string" ? r.id : "";
    if (original && original !== row.id && !(original in id_map)) id_map[original] = row.id;
    rows.push(row);
  }
  const remap = (x: unknown) => (Array.isArray(x) ? x : []).map((tb: any) =>
    tb && typeof tb === "object" && typeof tb.source_row_id === "string" && id_map[tb.source_row_id]
      ? { ...tb, source_row_id: id_map[tb.source_row_id] }
      : tb,
  );

  const tie_breakers = sanitizeTieBreakers(remap(rules.tie_breakers), usedIds, warnings);

  const manifest: GameManifest = {
    meta: {
      schema_version: meta.schema_version ?? "1.0",
      game_id: slugify(str(meta.game_id) || str(meta.title) || "nowa-gra"),
      title: str(meta.title) || "Nowa gra",
      ...(str(meta.original_title) ? { original_title: str(meta.original_title) } : {}),
      players: { min: pmin, max: pmax },
      ...(str(meta.source_notes) ? { source_notes: str(meta.source_notes) } : {}),
    },
    rules: {
      win_condition: win,
      ...(num(rules.global_min_score) !== undefined ? { global_min_score: num(rules.global_min_score) } : {}),
      ...(num(rules.global_max_score) !== undefined ? { global_max_score: num(rules.global_max_score) } : {}),
      tie_breakers,
    },
    rows,
    // Wentyl bezpieczeństwa jest zawsze obecny.
    manual_bonus: { enabled: true, label: str(raw.manual_bonus?.label) || "Korekty ręczne" },
    ...(raw.solo_config ? { solo_config: sanitizeSolo(raw.solo_config, warnings) } : {}),
  };
  if (raw.flow) {
    const flow = sanitizeFlow(raw.flow, warnings);
    if (flow) manifest.flow = flow;
  }
  if (raw.guide) {
    const guide = sanitizeGuide(raw.guide, warnings);
    if (guide) manifest.guide = guide;
  }
  return { manifest, warnings, id_map };
}


// ---------- pomocnicze (wejście z AI bywa „prawie dobre”: liczby jako tekst itp.) ----------

function str(x: unknown): string {
  return typeof x === "string" ? x.trim() : "";
}

/** Liczba albo liczba zapisana tekstem ("5", "-2", "1,5"); w innym wypadku undefined. */
export function num(x: unknown): number | undefined {
  if (typeof x === "number") return Number.isFinite(x) ? x : undefined;
  if (typeof x === "string" && x.trim() !== "") {
    const n = Number(x.trim().replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function numList(x: unknown): number[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const out = x.map(num);
  return out.every((n) => n !== undefined) ? (out as number[]) : undefined;
}

function numMap(x: unknown): Record<string, number> | undefined {
  if (!x || typeof x !== "object" || Array.isArray(x)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(x)) {
    const key = num(k);
    const val = num(v);
    if (key === undefined || val === undefined) return undefined;
    out[String(key)] = val;
  }
  return out;
}

function bool(x: unknown): boolean | undefined {
  if (typeof x === "boolean") return x;
  if (x === "true") return true;
  if (x === "false") return false;
  return undefined;
}

/** Identyfikator w stylu „moja-gra-2”: małe litery ASCII, cyfry, myślniki/podkreślenia. */
export function slugify(s: string): string {
  const map: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
  const out = s
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => map[c])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return out || "nowa-gra";
}

const ROUNDINGS = ["floor", "ceil", "round"];
const TIE_RULES = ["split_floor", "split_ceil", "full_each_skip_next", "full_each_keep_next", "none"];
const INPUT_MODES = ["single", "additive_list", "live_counter"];

/**
 * Sanityzuje pojedynczy wiersz (używane także dla wierszy z nakładek).
 * usedIds: zajęte identyfikatory, do których dopisywany jest id tego wiersza.
 */
export function sanitizeRow(input: unknown, usedIds: Set<string>, warnings: string[]): Row | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    warnings.push("Pominięto wiersz, który nie jest obiektem.");
    return null;
  }
  const r = input as Record<string, any>;
  let id = str(r.id) ? slugify(str(r.id)).replace(/-/g, "_") : `row_${usedIds.size + 1}`;
  if (usedIds.has(id)) {
    let n = 2;
    while (usedIds.has(`${id}_${n}`)) n++;
    warnings.push(`Zduplikowane id wiersza „${id}”, zmieniono na „${id}_${n}”.`);
    id = `${id}_${n}`;
  }
  usedIds.add(id);

  let module = r.module as ModuleName;
  let params: Record<string, any> = r.params && typeof r.params === "object" && !Array.isArray(r.params) ? { ...r.params } : {};
  if (!MODULE_NAMES.includes(module)) {
    warnings.push(`Wiersz „${id}”: nieznany moduł „${String(r.module)}”, zamieniono na direct_sum.`);
    module = "direct_sum";
    params = { input_mode: "additive_list", allow_negative: false };
  }
  fixParams(module, params, id, warnings);
  if (module === "round_tracker") {
    const sub = params.sub_module;
    if (sub !== undefined && (!MODULE_NAMES.includes(sub) || sub === "round_tracker")) {
      warnings.push(`Wiersz „${id}”: nieprawidłowy sub_module „${String(sub)}”, użyto direct_sum.`);
      params.sub_module = "direct_sum";
      params.sub_params = {};
    }
    params.sub_params = params.sub_params && typeof params.sub_params === "object" ? params.sub_params : {};
    fixParams(params.sub_module ?? "direct_sum", params.sub_params, id, warnings);
    if (params.penalty_module !== undefined) {
      if (!MODULE_NAMES.includes(params.penalty_module) || params.penalty_module === "round_tracker") {
        warnings.push(`Wiersz „${id}”: nieprawidłowy penalty_module, usunięto.`);
        delete params.penalty_module;
        delete params.penalty_params;
      } else {
        params.penalty_params = params.penalty_params && typeof params.penalty_params === "object" ? params.penalty_params : {};
        fixParams(params.penalty_module, params.penalty_params, id, warnings);
      }
    }
    const rounds = num(params.rounds);
    if (params.rounds !== "dynamic" && !(rounds !== undefined && Number.isInteger(rounds) && rounds >= 1)) {
      warnings.push(`Wiersz „${id}”: nieprawidłowa liczba rund, ustawiono "dynamic".`);
      params.rounds = "dynamic";
    } else if (params.rounds !== "dynamic") {
      params.rounds = rounds;
    }
    for (const k of ["clamp_min_per_round", "clamp_min"]) {
      if (params[k] !== undefined) {
        const n = num(params[k]);
        if (n === undefined) delete params[k];
        else params[k] = n;
      }
    }
    if (params.clamp_mode !== undefined && params.clamp_mode !== "cumulative" && params.clamp_mode !== "per_round") delete params.clamp_mode;
  }

  const row: Row = { id, label: str(r.label) || id, module, params };
  if (str(r.group)) row.group = str(r.group);
  if (str(r.hint)) row.hint = str(r.hint);
  if (r.caps && typeof r.caps === "object") {
    const caps: NonNullable<Row["caps"]> = {};
    if (num(r.caps.min_points) !== undefined) caps.min_points = num(r.caps.min_points);
    if (num(r.caps.max_points) !== undefined) caps.max_points = num(r.caps.max_points);
    if (Object.keys(caps).length) row.caps = caps;
  }
  if (Array.isArray(r.applies_to)) {
    const roles = r.applies_to.filter((x: unknown) => x === "human" || x === "automa");
    if (roles.length) row.applies_to = roles;
  }
  return row;
}

export function sanitizeTieBreakers(input: unknown, rowIds: Set<string>, warnings: string[]): TieBreaker[] {
  const out: TieBreaker[] = [];
  const seen = new Set<string>();
  for (const tb of Array.isArray(input) ? input : []) {
    if (!tb || typeof tb !== "object") {
      warnings.push("Pominięto nieprawidłowe kryterium remisowe.");
      continue;
    }
    let id = str(tb.id) || str(tb.source_row_id) || `tie_${out.length + 1}`;
    if (seen.has(id)) id = `${id}_${out.length + 1}`;
    seen.add(id);
    const item: TieBreaker = { id, label: str(tb.label) || id, direction: tb.direction === "lowest" ? "lowest" : "highest" };
    if (tb.source_row_id !== undefined && tb.source_row_id !== null && tb.source_row_id !== "") {
      if (rowIds.has(tb.source_row_id)) {
        item.source_row_id = tb.source_row_id;
        if (tb.source_value === "input" || tb.source_value === "input_count") item.source_value = tb.source_value;
      } else {
        warnings.push(`Kryterium „${id}”: source_row_id „${tb.source_row_id}” nie istnieje, kryterium wymaga ręcznego wpisu.`);
      }
    }
    out.push(item);
  }
  return out;
}

function fixParams(module: string, params: Record<string, any>, id: string, warnings: string[]): void {
  const numKey = (k: string, fallback?: number) => {
    const n = num(params[k]);
    if (n !== undefined) params[k] = n;
    else if (fallback !== undefined) {
      if (params[k] !== undefined) warnings.push(`Wiersz „${id}”: nieprawidłowe ${k}, ustawiono ${fallback}.`);
      params[k] = fallback;
    } else delete params[k];
  };
  const boolKey = (k: string, fallback?: boolean) => {
    const b = bool(params[k]);
    if (b !== undefined) params[k] = b;
    else if (fallback !== undefined) params[k] = fallback;
    else delete params[k];
  };
  const enumKey = (k: string, allowed: string[], fallback: string) => {
    if (!allowed.includes(params[k])) {
      if (params[k] !== undefined) warnings.push(`Wiersz „${id}”: nieznana wartość ${k} „${String(params[k])}”, użyto „${fallback}”.`);
      params[k] = fallback;
    }
  };

  if (module === "ratio_multiplier" || module === "penalty_and_caps") {
    const per = num(params.per);
    if (!(per !== undefined && per > 0)) {
      if (params.per !== undefined) warnings.push(`Wiersz „${id}”: per <= 0, ustawiono 1.`);
      params.per = 1;
    } else params.per = per;
    numKey("points", module === "penalty_and_caps" ? -1 : 1);
    enumKey("rounding", ROUNDINGS, "floor");
    numKey("max_points");
  }
  if (module === "direct_sum") {
    enumKey("input_mode", INPUT_MODES, "additive_list");
    boolKey("allow_negative", false);
    if (params.sign !== undefined) {
      const sign = num(params.sign);
      if (sign !== 1 && sign !== -1) {
        warnings.push(`Wiersz „${id}”: sign musi wynosić 1 lub -1, ustawiono 1.`);
        params.sign = 1;
      } else params.sign = sign;
    }
    if (params.buttons !== undefined) {
      const b = numList(params.buttons)?.filter((n) => n !== 0);
      if (b && b.length) params.buttons = b.slice(0, 6);
      else delete params.buttons;
    }
  }
  if (module === "majority_ranking") {
    numKey("min_threshold", 1);
    numKey("base_multiplier", 0);
    enumKey("tie_rule", TIE_RULES, "split_floor");
    if (params.rewards !== undefined) {
      const list = numList(params.rewards);
      if (list) params.rewards = list;
      else {
        warnings.push(`Wiersz „${id}”: nagrody (rewards) muszą być listą liczb.`);
        delete params.rewards;
      }
    }
    if (params.rewards_by_players !== undefined) {
      const ok: Record<string, number[]> = {};
      if (params.rewards_by_players && typeof params.rewards_by_players === "object") {
        for (const [k, v] of Object.entries(params.rewards_by_players)) {
          const list = numList(v);
          if (/^\d+\+?$/.test(k) && list) ok[k] = list;
          else warnings.push(`Wiersz „${id}”: pominięto nagrody dla „${k}” (klucz „2” lub „3+”, wartość: lista liczb).`);
        }
      }
      if (Object.keys(ok).length) params.rewards_by_players = ok;
      else delete params.rewards_by_players;
    }
    if (!params.rewards && !params.rewards_by_players) {
      warnings.push(`Wiersz „${id}”: brak nagród w majority_ranking.`);
      params.rewards = [];
    }
  }
  if (module === "tiered_table") {
    enumKey("mode", ["single_lookup", "multi_instance"], "single_lookup");
    enumKey("overflow_rule", ["cap", "linear_extra"], "cap");
    numKey("overflow_points");
    const table = numMap(params.table);
    if (!table) {
      warnings.push(`Wiersz „${id}”: brak lub nieprawidłowa tabela progowa.`);
      params.table = {};
    } else params.table = table;
  }
  if (module === "set_collection") {
    const symbols = Array.isArray(params.symbols) ? params.symbols.map((x: unknown) => str(x)).filter(Boolean) : [];
    if (!symbols.length) warnings.push(`Wiersz „${id}”: brak listy symboli w set_collection.`);
    params.symbols = [...new Set(symbols)];
    if (typeof params.squared_each !== "number") boolKey("squared_each");
    numKey("distinct_set_bonus");
    boolKey("wildcards");
    if (params.unique_count_table !== undefined) {
      const t = numMap(params.unique_count_table);
      if (t) params.unique_count_table = t;
      else delete params.unique_count_table;
    }
  }
  if (module === "boolean_bonus") {
    numKey("points", 0);
    boolKey("exclusive", false);
  }
}

function sanitizeSolo(raw: any, warnings: string[]): NonNullable<GameManifest["solo_config"]> {
  const model = raw?.model === "automa" ? "automa" : "byos";
  const out: NonNullable<GameManifest["solo_config"]> = { model };
  if (Array.isArray(raw?.solo_thresholds)) {
    const list = raw.solo_thresholds.filter(
      (t: any) => t && num(t.min_score) !== undefined,
    );
    if (list.length !== raw.solo_thresholds.length) warnings.push("Pominięto progi solo bez liczbowego min_score.");
    out.solo_thresholds = list
      .map((t: any) => ({ min_score: num(t.min_score)!, label: str(t.label) || `${num(t.min_score)}+ pkt` }))
      .sort((a: any, b: any) => a.min_score - b.min_score);
  }
  return out;
}

// ---------- nakładki (RulePatch) ----------

export interface SanitizePatchResult {
  patch: RulePatch;
  warnings: string[];
  /** Wynik nałożenia na grę bazową (gdy podano base i nałożenie się udało). */
  composed?: GameManifest;
}

const DEFAULT_PRIORITY: Record<RulePatch["type"], number> = { variant: 10, expansion: 20, solo: 90 };

/**
 * Walidator nakładki z AI. Gdy podano grę bazową, sprawdza odwołania do wierszy
 * (after_row_id, replace_row, remove_row) i odrzuca błędne operacje z ostrzeżeniem.
 */
export function sanitizePatch(input: unknown, base?: GameManifest): SanitizePatchResult {
  if (!input || typeof input !== "object") throw new Error("Nakładka musi być obiektem.");
  const raw = cloneJson(input) as any;
  const warnings: string[] = [];
  const type: RulePatch["type"] = ["variant", "expansion", "solo"].includes(raw.type) ? raw.type : "expansion";
  if (raw.type !== undefined && raw.type !== type) warnings.push(`Nieznany typ nakładki „${raw.type}”, użyto „expansion”.`);
  const target = str(raw.target_game_id) || base?.meta.game_id || "unknown-game";
  if (base && target !== base.meta.game_id) {
    warnings.push(`target_game_id „${target}” nie pasuje do gry bazowej, ustawiono „${base.meta.game_id}”.`);
  }
  const priority = num(raw.priority);
  const title = str(raw.title) || "Nowa nakładka";
  const patch: RulePatch = {
    patch_id: slugify(str(raw.patch_id) || `${base?.meta.game_id ?? target}-${title}`),
    target_game_id: base?.meta.game_id ?? target,
    type,
    title,
    priority: priority !== undefined ? priority : DEFAULT_PRIORITY[type],
    exclusive_group: str(raw.exclusive_group) || null,
    operations: {},
  };
  const ops = raw.operations && typeof raw.operations === "object" ? raw.operations : {};

  // Śledzimy, jakie wiersze istnieją po kolejnych operacjach (kolejność jak w composeManifest).
  const existing = new Set(base ? base.rows.map((r) => r.id) : []);
  const known = (id: string) => !base || existing.has(id);

  if (Array.isArray(ops.remove_row)) {
    const list: string[] = [];
    for (const id of ops.remove_row) {
      if (typeof id === "string" && known(id)) {
        list.push(id);
        existing.delete(id);
      } else warnings.push(`remove_row: brak wiersza „${String(id)}” w grze bazowej, pominięto.`);
    }
    if (list.length) patch.operations.remove_row = list;
  }

  if (Array.isArray(ops.replace_row)) {
    const list: NonNullable<RulePatch["operations"]["replace_row"]> = [];
    for (const op of ops.replace_row) {
      const target = str(op?.row_id) || str(op?.row?.id);
      if (!target || !known(target)) {
        warnings.push(`replace_row: brak wiersza „${target}” w grze bazowej, pominięto.`);
        continue;
      }
      const ids = new Set<string>();
      const row = sanitizeRow({ ...op.row, id: target }, ids, warnings);
      if (row) list.push({ row_id: target, row: { ...row, id: target } });
    }
    if (list.length) patch.operations.replace_row = list;
  }

  if (Array.isArray(ops.add_rows)) {
    const list: NonNullable<RulePatch["operations"]["add_rows"]> = [];
    for (const op of ops.add_rows) {
      const row = sanitizeRow(op?.row ?? op, existing, warnings);
      if (!row) continue;
      let after: string | null = op?.after_row_id === null || op?.after_row_id === undefined ? null : str(op.after_row_id) || null;
      if (after !== null && base && !existing.has(after)) {
        warnings.push(`add_rows: wiersz „${row.id}” miał trafić po nieistniejącym „${after}”, dodano na końcu.`);
        after = null;
      }
      list.push({ after_row_id: after, row });
    }
    if (list.length) patch.operations.add_rows = list;
  }

  if (ops.modify_rules && typeof ops.modify_rules === "object") {
    const mr = ops.modify_rules;
    const out: NonNullable<RulePatch["operations"]["modify_rules"]> = {};
    if (mr.win_condition === "highest" || mr.win_condition === "lowest") out.win_condition = mr.win_condition;
    if (num(mr.global_min_score) !== undefined) out.global_min_score = num(mr.global_min_score);
    if (num(mr.global_max_score) !== undefined) out.global_max_score = num(mr.global_max_score);
    if (mr.tie_breakers !== undefined) out.tie_breakers = sanitizeTieBreakers(mr.tie_breakers, base ? existing : new Set(
      (Array.isArray(mr.tie_breakers) ? mr.tie_breakers : []).map((t: any) => t?.source_row_id).filter(Boolean),
    ), warnings);
    if (Object.keys(out).length) patch.operations.modify_rules = out;
  }

  if (ops.modify_meta && typeof ops.modify_meta === "object") {
    const mm = ops.modify_meta;
    const out: NonNullable<RulePatch["operations"]["modify_meta"]> = {};
    if (str(mm.title)) out.title = str(mm.title);
    if (str(mm.source_notes)) out.source_notes = str(mm.source_notes);
    if (mm.players && typeof mm.players === "object") {
      const players: { min?: number; max?: number } = {};
      const min = num(mm.players.min);
      const max = num(mm.players.max);
      if (min !== undefined && min >= 1) players.min = Math.floor(min);
      if (max !== undefined && max >= 1) players.max = Math.floor(max);
      if (players.min !== undefined && players.max !== undefined && players.max < players.min) {
        warnings.push("modify_meta: odwrócony zakres graczy, zamieniono min z max.");
        [players.min, players.max] = [players.max, players.min];
      }
      if (Object.keys(players).length) out.players = players;
    }
    if (Object.keys(out).length) patch.operations.modify_meta = out;
  }

  if (ops.solo_config && typeof ops.solo_config === "object") {
    patch.operations.solo_config = sanitizeSolo(ops.solo_config, warnings);
  }

  if (ops.flow && typeof ops.flow === "object") {
    const fp = sanitizeFlowPatch(ops.flow, warnings);
    if (fp) patch.operations.flow = fp;
  }

  if (ops.guide && typeof ops.guide === "object") {
    const gp = sanitizeGuidePatch(ops.guide, warnings);
    if (gp) {
      patch.operations.guide = gp;
      if (base) for (const e of unmatchedGuideExtensions(base.guide, gp)) warnings.push(`Przewodnik: dopisek do kroku „${e.step_id ?? e.kind}” nie pasuje do gry bazowej i zostanie pominięty.`);
    }
  }

  let composed: GameManifest | undefined;
  if (base) {
    try {
      composed = composeManifest(base, [patch]);
    } catch (e) {
      warnings.push(`Nie udało się nałożyć na grę bazową: ${(e as Error).message}`);
    }
  }
  return { patch, warnings, ...(composed ? { composed } : {}) };
}
