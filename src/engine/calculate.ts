import { scoreModule, toNumber } from "./modules.ts";
import type { GameManifest, MatchResult, MatchState, RankingEntry, Row, SoloResult } from "./types.ts";

export const MANUAL_ROW_ID = "manual_bonus";

function rowAppliesTo(row: Row, role: string | undefined): boolean {
  if (!row.applies_to || row.applies_to.length === 0) return true;
  return row.applies_to.includes(role ?? "human");
}

/**
 * Liczy cały stół naraz (moduły globalne porównują graczy).
 * Funkcja jest czysta: nie modyfikuje argumentów.
 */
export function calculateMatch(state: MatchState, manifest: GameManifest): MatchResult {
  const warnings: string[] = [];
  const breakdown: MatchResult["breakdown"] = {};
  const round_details: MatchResult["round_details"] = {};
  for (const pl of state.players) {
    breakdown[pl.id] = {};
    round_details[pl.id] = {};
  }

  const { min, max } = manifest.meta.players;
  if (state.players.length < min || state.players.length > max) {
    warnings.push(`Liczba graczy (${state.players.length}) poza zakresem ${min}-${max}.`);
  }

  for (const row of manifest.rows) {
    const eligible = state.players.filter((pl) => rowAppliesTo(row, pl.role));
    const values: Record<string, unknown> = {};
    for (const pl of eligible) values[pl.id] = state.inputs[pl.id]?.[row.id];

    const result = scoreModule(row.module, values, row.params, eligible);

    if (row.module === "boolean_bonus" && row.params.exclusive) {
      const winners = eligible.filter((pl) => values[pl.id] === true);
      if (winners.length > 1) {
        warnings.push(`Premia „${row.label}” jest wyłączna, a zaznaczyło ją ${winners.length} graczy.`);
      }
    }

    for (const pl of state.players) {
      let pts = eligible.includes(pl) ? (result.points[pl.id] ?? 0) : 0;
      if (row.caps) {
        if (typeof row.caps.min_points === "number") pts = Math.max(row.caps.min_points, pts);
        if (typeof row.caps.max_points === "number") pts = Math.min(row.caps.max_points, pts);
      }
      breakdown[pl.id][row.id] = pts;
      if (result.rounds[pl.id]) round_details[pl.id][row.id] = result.rounds[pl.id];
    }
  }

  const totals: Record<string, number> = {};
  for (const pl of state.players) {
    if (manifest.manual_bonus.enabled) {
      const manual = (state.manual_bonuses?.[pl.id] ?? []).reduce((s, e) => s + toNumber(e.points), 0);
      breakdown[pl.id][MANUAL_ROW_ID] = manual;
    }
    let total = Object.values(breakdown[pl.id]).reduce((s, n) => s + n, 0);
    const { global_min_score: lo, global_max_score: hi } = manifest.rules;
    if (typeof lo === "number") total = Math.max(lo, total);
    if (typeof hi === "number") total = Math.min(hi, total);
    totals[pl.id] = total;
  }

  const tie = rank(state, manifest, breakdown, totals);
  const solo = soloResult(state, manifest, totals);
  return { breakdown, round_details, totals, warnings, ...tie, ...(solo ? { solo } : {}) };
}

function soloResult(state: MatchState, manifest: GameManifest, totals: Record<string, number>): SoloResult | undefined {
  const thresholds = manifest.solo_config?.solo_thresholds;
  if (!thresholds || thresholds.length === 0) return undefined;
  const humans = state.players.filter((p) => (p.role ?? "human") === "human");
  if (humans.length !== 1) return undefined;
  const pid = humans[0].id;
  const score = totals[pid];
  const sorted = [...thresholds].sort((a, b) => a.min_score - b.min_score);
  let achieved: SoloResult["achieved"] = null;
  let next: SoloResult["next"] = null;
  for (const t of sorted) {
    if (score >= t.min_score) achieved = t;
    else if (!next) next = t;
  }
  const out: SoloResult = { player_id: pid, score, achieved, next };
  if (typeof state.solo_personal_best === "number") {
    out.personal_best = state.solo_personal_best;
    out.beat_personal_best = score > state.solo_personal_best;
  }
  return out;
}

// ---------- ranking i łańcuch remisowy ----------

function rank(
  state: MatchState,
  manifest: GameManifest,
  breakdown: MatchResult["breakdown"],
  totals: Record<string, number>,
) {
  const highest = manifest.rules.win_condition !== "lowest";
  const breakerValue = (tbIndex: number, pid: string): number | undefined => {
    const tb = manifest.rules.tie_breakers[tbIndex];
    if (tb.source_row_id) {
      if (tb.source_value === "input" || tb.source_value === "input_count") {
        const raw = state.inputs[pid]?.[tb.source_row_id];
        if (tb.source_value === "input_count") return Array.isArray(raw) ? raw.length : toNumber(raw) > 0 ? 1 : 0;
        return Array.isArray(raw) ? raw.reduce((s: number, n) => s + toNumber(n), 0) : toNumber(raw);
      }
      return breakdown[pid]?.[tb.source_row_id];
    }
    return state.tie_breaker_inputs?.[tb.id]?.[pid];
  };

  /** Rozbija grupę remisową kolejnymi kryteriami na uporządkowane podgrupy. */
  const resolve = (group: string[], from: number, missing: Set<string>): string[][] => {
    if (group.length < 2 || from >= manifest.rules.tie_breakers.length) return [group];
    const tb = manifest.rules.tie_breakers[from];
    const vals = group.map((pid) => breakerValue(from, pid));
    if (vals.some((v) => v === undefined)) {
      // Brak danych: nie zgadujemy, prosimy o wpis tego kryterium.
      missing.add(tb.id);
      return [group];
    }
    const sorted = [...group].sort((a, b) => {
      const d = breakerValue(from, a)! - breakerValue(from, b)!;
      return tb.direction === "lowest" ? d : -d;
    });
    const out: string[][] = [];
    let cur: string[] = [];
    for (const pid of sorted) {
      if (cur.length && breakerValue(from, cur[0]) !== breakerValue(from, pid)) {
        out.push(cur);
        cur = [];
      }
      cur.push(pid);
    }
    if (cur.length) out.push(cur);
    return out.flatMap((g) => resolve(g, from + 1, missing));
  };

  const ids = state.players.map((p) => p.id);
  const sortedIds = [...ids].sort((a, b) => (highest ? totals[b] - totals[a] : totals[a] - totals[b]));
  const byTotal: string[][] = [];
  for (const pid of sortedIds) {
    const last = byTotal[byTotal.length - 1];
    if (last && totals[last[0]] === totals[pid]) last.push(pid);
    else byTotal.push([pid]);
  }

  const ranking: RankingEntry[] = [];
  let tied_player_ids: string[] = [];
  let needs_tie_breaker = false;
  let missing_first: string[] = [];
  let position = 1;
  byTotal.forEach((group, gi) => {
    const missing = new Set<string>();
    const subgroups = resolve(group, 0, missing);
    if (gi === 0) {
      if (group.length > 1) tied_player_ids = [...group];
      if (subgroups[0].length > 1 && missing.size > 0) {
        needs_tie_breaker = true;
        missing_first = [...missing];
      }
    }
    for (const sg of subgroups) {
      for (const pid of sg) ranking.push({ player_id: pid, total: totals[pid], place: position });
      position += sg.length;
    }
  });

  return {
    ranking,
    needs_tie_breaker,
    tied_player_ids,
    missing_tie_breaker_ids: missing_first,
  };
}
