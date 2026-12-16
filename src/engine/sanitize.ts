import { cloneJson } from "./clone.ts";
import { MODULE_NAMES } from "./types.ts";
import type { GameManifest, ModuleName, Row } from "./types.ts";

export interface SanitizeResult {
  manifest: GameManifest;
  warnings: string[];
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
  let pmin = Number.isFinite(players.min) && players.min >= 1 ? Math.floor(players.min) : 1;
  let pmax = Number.isFinite(players.max) && players.max >= 1 ? Math.floor(players.max) : Math.max(pmin, 4);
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
  for (const r of Array.isArray(raw.rows) ? raw.rows : []) {
    const row = { ...r } as Row;
    let id = typeof row.id === "string" && row.id ? row.id : `row_${rows.length + 1}`;
    if (usedIds.has(id)) {
      let n = 2;
      while (usedIds.has(`${id}_${n}`)) n++;
      warnings.push(`Zduplikowane id wiersza „${id}”, zmieniono na „${id}_${n}”.`);
      id = `${id}_${n}`;
    }
    usedIds.add(id);
    row.id = id;
    row.label = typeof row.label === "string" && row.label ? row.label : id;
    row.params = row.params && typeof row.params === "object" ? row.params : {};

    if (!MODULE_NAMES.includes(row.module as ModuleName)) {
      warnings.push(`Wiersz „${id}”: nieznany moduł „${String(row.module)}”, zamieniono na direct_sum.`);
      row.module = "direct_sum";
      row.params = { input_mode: "additive_list", allow_negative: false };
    }
    fixParams(row.module, row.params, id, warnings);
    if (row.module === "round_tracker") {
      const sub = row.params.sub_module;
      if (sub !== undefined && (!MODULE_NAMES.includes(sub) || sub === "round_tracker")) {
        warnings.push(`Wiersz „${id}”: nieprawidłowy sub_module „${String(sub)}”, użyto direct_sum.`);
        row.params.sub_module = "direct_sum";
        row.params.sub_params = {};
      }
      if (row.params.sub_params) fixParams(row.params.sub_module ?? "direct_sum", row.params.sub_params, id, warnings);
      if (row.params.penalty_params) fixParams(row.params.penalty_module ?? "direct_sum", row.params.penalty_params, id, warnings);
      const rounds = row.params.rounds;
      if (rounds !== "dynamic" && !(Number.isInteger(rounds) && rounds >= 1)) {
        warnings.push(`Wiersz „${id}”: nieprawidłowa liczba rund, ustawiono "dynamic".`);
        row.params.rounds = "dynamic";
      }
    }
    rows.push(row);
  }

  const tie_breakers = [];
  for (const tb of Array.isArray(rules.tie_breakers) ? rules.tie_breakers : []) {
    if (!tb || typeof tb.id !== "string") {
      warnings.push("Pominięto kryterium remisowe bez id.");
      continue;
    }
    const out = { id: tb.id, label: tb.label ?? tb.id, direction: tb.direction === "lowest" ? "lowest" : "highest" } as any;
    if (tb.source_row_id !== undefined) {
      if (usedIds.has(tb.source_row_id)) {
        out.source_row_id = tb.source_row_id;
        if (tb.source_value === "input" || tb.source_value === "input_count") out.source_value = tb.source_value;
      }
      else warnings.push(`Kryterium „${tb.id}”: source_row_id „${tb.source_row_id}” nie istnieje, kryterium wymaga ręcznego wpisu.`);
    }
    tie_breakers.push(out);
  }

  const manifest: GameManifest = {
    meta: {
      schema_version: meta.schema_version ?? "1.0",
      game_id: meta.game_id ?? "unknown-game",
      title: meta.title ?? "Nowa gra",
      ...(meta.original_title ? { original_title: meta.original_title } : {}),
      players: { min: pmin, max: pmax },
      ...(meta.source_notes ? { source_notes: meta.source_notes } : {}),
    },
    rules: {
      win_condition: win,
      ...(typeof rules.global_min_score === "number" ? { global_min_score: rules.global_min_score } : {}),
      ...(typeof rules.global_max_score === "number" ? { global_max_score: rules.global_max_score } : {}),
      tie_breakers,
    },
    rows,
    // Wentyl bezpieczeństwa jest zawsze obecny.
    manual_bonus: { enabled: true, label: raw.manual_bonus?.label ?? "Korekty ręczne" },
    ...(raw.solo_config ? { solo_config: sanitizeSolo(raw.solo_config, warnings) } : {}),
  };
  return { manifest, warnings };
}

function fixParams(module: string, params: Record<string, any>, id: string, warnings: string[]): void {
  if (module === "ratio_multiplier" || module === "penalty_and_caps") {
    if (!(typeof params.per === "number" && params.per > 0)) {
      if (params.per !== undefined) warnings.push(`Wiersz „${id}”: per <= 0, ustawiono 1.`);
      params.per = 1;
    }
    params.points ??= module === "penalty_and_caps" ? -1 : 1;
    params.rounding ??= "floor";
  }
  if (module === "direct_sum") {
    params.input_mode ??= "additive_list";
    params.allow_negative ??= false;
    if (params.sign !== undefined && params.sign !== 1 && params.sign !== -1) {
      warnings.push(`Wiersz „${id}”: sign musi wynosić 1 lub -1, ustawiono 1.`);
      params.sign = 1;
    }
  }
  if (module === "majority_ranking") {
    params.min_threshold ??= 1;
    params.base_multiplier ??= 0;
    params.tie_rule ??= "split_floor";
    if (!params.rewards && !params.rewards_by_players) {
      warnings.push(`Wiersz „${id}”: brak nagród w majority_ranking.`);
      params.rewards = [];
    }
  }
  if (module === "tiered_table") {
    params.mode ??= "single_lookup";
    params.overflow_rule ??= "cap";
    if (!params.table || typeof params.table !== "object") {
      warnings.push(`Wiersz „${id}”: brak tabeli progowej.`);
      params.table = {};
    }
  }
}

function sanitizeSolo(raw: any, warnings: string[]): NonNullable<GameManifest["solo_config"]> {
  const model = raw?.model === "automa" ? "automa" : "byos";
  const out: NonNullable<GameManifest["solo_config"]> = { model };
  if (Array.isArray(raw?.solo_thresholds)) {
    const list = raw.solo_thresholds.filter(
      (t: any) => t && typeof t.min_score === "number" && Number.isFinite(t.min_score),
    );
    if (list.length !== raw.solo_thresholds.length) warnings.push("Pominięto progi solo bez liczbowego min_score.");
    out.solo_thresholds = list
      .map((t: any) => ({ min_score: t.min_score, label: typeof t.label === "string" ? t.label : `${t.min_score}+ pkt` }))
      .sort((a: any, b: any) => a.min_score - b.min_score);
  }
  return out;
}
