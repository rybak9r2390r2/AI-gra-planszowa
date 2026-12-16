import type { ModuleName, Player, TieRule } from "./types.ts";

/** Wartości wiersza dla graczy, których wiersz dotyczy: values[playerId] = surowy wpis. */
export type RowValues = Record<string, unknown>;
export type Points = Record<string, number>;
type Params = Record<string, any>;

export function toNumber(x: unknown): number {
  return typeof x === "number" && Number.isFinite(x) ? x : 0;
}

function toNumberList(x: unknown): number[] {
  if (Array.isArray(x)) return x.map(toNumber);
  return [toNumber(x)];
}

function applyRounding(x: number, mode: string | undefined): number {
  if (mode === "ceil") return Math.ceil(x);
  if (mode === "round") return Math.round(x);
  return Math.floor(x);
}

// ---------- direct_sum ----------

function directSum(values: RowValues, p: Params): Points {
  const sign = p.sign === -1 ? -1 : 1;
  const out: Points = {};
  for (const [pid, raw] of Object.entries(values)) {
    let sum = 0;
    for (const n of toNumberList(raw)) {
      // Bez allow_negative wpisy ujemne są ignorowane (traktowane jak 0).
      sum += p.allow_negative || n >= 0 ? n : 0;
    }
    out[pid] = sum * sign;
  }
  return out;
}

// ---------- ratio_multiplier / penalty_and_caps ----------

function ratioMultiplier(values: RowValues, p: Params, defaultPoints = 1): Points {
  const per = toNumber(p.per) > 0 ? toNumber(p.per) : 1;
  const mult = typeof p.points === "number" ? p.points : defaultPoints;
  const out: Points = {};
  for (const [pid, raw] of Object.entries(values)) {
    let pts = applyRounding(toNumber(raw) / per, p.rounding) * mult;
    if (typeof p.max_points === "number") {
      pts = Math.max(-p.max_points, Math.min(p.max_points, pts));
    }
    out[pid] = pts;
  }
  return out;
}

// ---------- tiered_table ----------

/** Tabela: klucz = liczba elementów, wartość = punkty. Szukamy najwyższego progu <= n. */
export function tierLookup(n: number, p: Params): number {
  const table: Record<string, number> = p.table ?? {};
  const keys = Object.keys(table).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (keys.length === 0 || n < keys[0]) return 0;
  const maxKey = keys[keys.length - 1];
  if (n > maxKey && p.overflow_rule === "linear_extra") {
    return table[String(maxKey)] + (n - maxKey) * toNumber(p.overflow_points);
  }
  let best = keys[0];
  for (const k of keys) if (k <= n) best = k;
  return table[String(best)];
}

function tieredTable(values: RowValues, p: Params): Points {
  const out: Points = {};
  for (const [pid, raw] of Object.entries(values)) {
    if (p.mode === "multi_instance") {
      // Lista wartości pojedynczych instancji, np. długości tras [4, 4, 2, 2, 2].
      const list = Array.isArray(raw) ? raw.map(toNumber) : [];
      out[pid] = list.reduce((s, n) => s + tierLookup(n, p), 0);
    } else {
      out[pid] = tierLookup(toNumber(raw), p);
    }
  }
  return out;
}

// ---------- set_collection ----------

export const WILDCARD_KEY = "_wild";

function scoreCounts(counts: number[], p: Params): number {
  let pts = 0;
  if (p.squared_each) {
    const mult = typeof p.squared_each === "number" ? p.squared_each : 1;
    pts += mult * counts.reduce((s, c) => s + c * c, 0);
  }
  if (p.distinct_set_bonus) {
    pts += p.distinct_set_bonus * Math.min(...counts);
  }
  if (p.unique_count_table) {
    const unique = counts.filter((c) => c > 0).length;
    pts += tierLookup(unique, { table: p.unique_count_table });
  }
  return pts;
}

/** Rozdziela jokery tak, by zmaksymalizować wynik (pełne przeszukanie, jokerów jest mało). */
function bestWithWildcards(counts: number[], wild: number, p: Params): number {
  let best = -Infinity;
  const cur = counts.slice();
  const rec = (i: number, left: number) => {
    if (i === cur.length - 1) {
      cur[i] += left;
      best = Math.max(best, scoreCounts(cur, p));
      cur[i] -= left;
      return;
    }
    for (let k = 0; k <= left; k++) {
      cur[i] += k;
      rec(i + 1, left - k);
      cur[i] -= k;
    }
  };
  rec(0, wild);
  return best;
}

function setCollection(values: RowValues, p: Params): Points {
  const symbols: string[] = p.symbols ?? [];
  const out: Points = {};
  for (const [pid, raw] of Object.entries(values)) {
    const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const counts = symbols.map((s) => Math.max(0, toNumber(input[s])));
    const wild = p.wildcards ? Math.max(0, Math.floor(toNumber(input[WILDCARD_KEY]))) : 0;
    out[pid] = symbols.length === 0 ? 0 : wild > 0 ? bestWithWildcards(counts, wild, p) : scoreCounts(counts, p);
  }
  return out;
}

// ---------- majority_ranking ----------

export function pickRewards(p: Params, playerCount: number): number[] {
  const byPlayers: Record<string, number[]> | undefined = p.rewards_by_players;
  if (byPlayers) {
    if (byPlayers[String(playerCount)]) return byPlayers[String(playerCount)];
    let bestMin = -1;
    let chosen: number[] | undefined;
    for (const [key, arr] of Object.entries(byPlayers)) {
      const m = /^(\d+)\+$/.exec(key);
      if (m) {
        const min = Number(m[1]);
        if (min <= playerCount && min > bestMin) {
          bestMin = min;
          chosen = arr;
        }
      }
    }
    if (chosen) return chosen;
  }
  return p.rewards ?? [];
}

function majorityRanking(values: RowValues, p: Params, players: Player[]): Points {
  const rewards = pickRewards(p, players.length);
  const base = toNumber(p.base_multiplier);
  const threshold = typeof p.min_threshold === "number" ? p.min_threshold : 1;
  const rule: TieRule = p.tie_rule ?? "split_floor";
  const out: Points = {};
  const eligible: { pid: string; v: number }[] = [];
  for (const [pid, raw] of Object.entries(values)) {
    const v = toNumber(raw);
    out[pid] = base * v;
    if (v >= threshold) eligible.push({ pid, v });
  }
  eligible.sort((a, b) => b.v - a.v);

  let place = 0; // indeks nagrody dla bieżącej grupy
  let i = 0;
  while (i < eligible.length) {
    let j = i;
    while (j < eligible.length && eligible[j].v === eligible[i].v) j++;
    const group = eligible.slice(i, j);
    const k = group.length;
    const at = (idx: number) => rewards[idx] ?? 0;
    let each = 0;
    let advance = k;
    if (k === 1) {
      each = at(place);
    } else if (rule === "split_floor" || rule === "split_ceil") {
      let sum = 0;
      for (let t = 0; t < k; t++) sum += at(place + t);
      each = rule === "split_floor" ? Math.floor(sum / k) : Math.ceil(sum / k);
    } else if (rule === "full_each_skip_next") {
      each = at(place);
    } else if (rule === "full_each_keep_next") {
      each = at(place);
      advance = 1;
    } else {
      each = 0; // none: remis nie daje nagrody
    }
    for (const g of group) out[g.pid] += each;
    place += advance;
    i = j;
  }
  return out;
}

// ---------- boolean_bonus ----------

function booleanBonus(values: RowValues, p: Params): Points {
  const out: Points = {};
  for (const [pid, raw] of Object.entries(values)) {
    out[pid] = raw === true ? toNumber(p.points) : 0;
  }
  return out;
}

// ---------- round_tracker ----------

export interface RoundTrackerResult {
  points: Points;
  rounds: Record<string, number[]>;
}

function isRoundObject(x: unknown): x is { main?: unknown; penalty?: unknown } {
  return !!x && typeof x === "object" && !Array.isArray(x) && ("main" in x || "penalty" in x);
}

export function roundTracker(values: RowValues, p: Params, players: Player[]): RoundTrackerResult {
  const pids = Object.keys(values);
  const lists: Record<string, unknown[]> = {};
  let roundCount = typeof p.rounds === "number" ? p.rounds : 0;
  for (const pid of pids) {
    const raw = values[pid];
    lists[pid] = Array.isArray(raw) ? raw : [];
    if (p.rounds === "dynamic") roundCount = Math.max(roundCount, lists[pid].length);
  }
  const clampMin: number | undefined =
    typeof p.clamp_min_per_round === "number"
      ? p.clamp_min_per_round
      : typeof p.clamp_min === "number"
        ? p.clamp_min
        : undefined;
  const cumulative = p.clamp_mode === "cumulative";

  const rounds: Record<string, number[]> = {};
  const running: Record<string, number> = {};
  for (const pid of pids) {
    rounds[pid] = [];
    running[pid] = 0;
  }
  for (let r = 0; r < roundCount; r++) {
    const main: RowValues = {};
    const pen: RowValues = {};
    for (const pid of pids) {
      const entry = lists[pid][r];
      if (isRoundObject(entry)) {
        main[pid] = entry.main;
        pen[pid] = entry.penalty;
      } else {
        main[pid] = entry;
      }
    }
    const mainPts = scoreModule(p.sub_module ?? "direct_sum", main, p.sub_params ?? {}, players).points;
    const penPts = p.penalty_module
      ? scoreModule(p.penalty_module, pen, p.penalty_params ?? {}, players).points
      : {};
    for (const pid of pids) {
      let pts = (mainPts[pid] ?? 0) + (penPts[pid] ?? 0);
      if (clampMin !== undefined) {
        if (cumulative) {
          // Tor punktów nie schodzi poniżej progu (np. Azul: wynik nie spada poniżej 0).
          pts = Math.max(clampMin, running[pid] + pts) - running[pid];
        } else {
          pts = Math.max(clampMin, pts);
        }
      }
      running[pid] += pts;
      rounds[pid].push(pts);
    }
  }
  if (p.rounds === "dynamic") {
    // Pokazujemy tylko rundy faktycznie wpisane przez danego gracza.
    for (const pid of pids) rounds[pid] = rounds[pid].slice(0, lists[pid].length);
  }
  return { points: running, rounds };
}

// ---------- dyspozytor ----------

export function scoreModule(
  module: ModuleName | string,
  values: RowValues,
  params: Params,
  players: Player[],
): RoundTrackerResult {
  switch (module) {
    case "direct_sum":
      return { points: directSum(values, params), rounds: {} };
    case "ratio_multiplier":
      return { points: ratioMultiplier(values, params), rounds: {} };
    case "penalty_and_caps":
      return { points: ratioMultiplier(values, params, -1), rounds: {} };
    case "tiered_table":
      return { points: tieredTable(values, params), rounds: {} };
    case "set_collection":
      return { points: setCollection(values, params), rounds: {} };
    case "majority_ranking":
      return { points: majorityRanking(values, params, players), rounds: {} };
    case "boolean_bonus":
      return { points: booleanBonus(values, params), rounds: {} };
    case "round_tracker":
      return roundTracker(values, params, players);
    default:
      throw new Error(`Nieznany moduł: ${module}`);
  }
}
