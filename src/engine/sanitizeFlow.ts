// Normalizacja sekcji flow (z szablonu, nakładki, pliku lub w przyszłości z AI) do formy kanonicznej.
// Naprawia typy i usuwa śmieci z ostrzeżeniem; spójność (odwołania, próbna runda) sprawdza validateFlow.
import type { FlowActionDef, FlowCard, FlowPatch, FlowRounds, FlowVariableDef, GameFlowSpec, QuickDelta, SetupRule } from "./flowTypes.ts";
import { END_GAME_QUESTION_MAX } from "./flowTypes.ts";

const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

function num(x: unknown): number | undefined {
  if (typeof x === "number") return Number.isFinite(x) ? x : undefined;
  if (typeof x === "string" && x.trim() !== "") {
    const n = Number(x.trim().replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

const idOf = (x: unknown): string =>
  str(x)
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => ({ ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" })[c]!)
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");

function strings(x: unknown, max: number): string[] {
  return (Array.isArray(x) ? x : []).map(str).filter(Boolean).slice(0, max);
}

function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  for (let k = 2; used.has(id); k++) id = `${base}_${k}`;
  used.add(id);
  return id;
}

export function sanitizeVariable(raw: any, used: Set<string>, w: string[]): FlowVariableDef | null {
  if (!raw || typeof raw !== "object") return null;
  const base = idOf(raw.id) || idOf(raw.label);
  if (!base) {
    w.push("Pominięto zmienną bez id.");
    return null;
  }
  if (used.has(base)) w.push(`Zduplikowane id zmiennej „${base}”.`);
  const id = uniqueId(base, used);
  const scope = raw.scope === "global" || raw.scope === "round" ? raw.scope : "player";
  if (raw.scope !== undefined && raw.scope !== scope) w.push(`Zmienna „${id}”: nieznany zasięg „${raw.scope}”, użyto „player”.`);
  const v: FlowVariableDef = { id, label: str(raw.label) || id, scope, initial: num(raw.initial) ?? 0 };
  const min = num(raw.min);
  const max = num(raw.max);
  if (min !== undefined) v.min = min;
  if (max !== undefined) v.max = max;
  if (v.min !== undefined && v.max !== undefined && v.min > v.max) {
    w.push(`Zmienna „${id}”: min > max, zamieniono.`);
    [v.min, v.max] = [v.max, v.min];
  }
  if (str(raw.maps_to_score_row)) v.maps_to_score_row = str(raw.maps_to_score_row);
  if (raw.score_part === "penalty" || raw.score_part === "main") v.score_part = raw.score_part;
  return v;
}

export function sanitizeSetupRule(raw: any, used: Set<string>, w: string[]): SetupRule | null {
  if (typeof raw === "string") raw = { label: raw };
  if (!raw || typeof raw !== "object" || !str(raw.label)) return null;
  const id = uniqueId(idOf(raw.id) || `krok_${used.size + 1}`, used);
  const kind = raw.kind === "sum_budget" ? "sum_budget" : "checklist";
  const r: SetupRule = { id, label: str(raw.label), kind };
  if (str(raw.hint)) r.hint = str(raw.hint);
  if (kind === "sum_budget") {
    r.variable_ids = strings(raw.variable_ids, 10).map(idOf).filter(Boolean);
    const t = num(raw.target_sum);
    if (t === undefined) w.push(`Krok przygotowania „${id}”: brak target_sum.`);
    else r.target_sum = t;
  }
  return r;
}

function sanitizeDeltas(raw: unknown, w: string[], ctx: string): QuickDelta[] {
  const out: QuickDelta[] = [];
  for (const d of Array.isArray(raw) ? raw : []) {
    const var_id = idOf(d?.var_id);
    const delta = num(d?.delta);
    if (!var_id || delta === undefined || delta === 0) {
      w.push(`${ctx}: pominięto nieprawidłowy szybki przycisk.`);
      continue;
    }
    if (d.automatic === true && delta < 0) w.push(ctx + " · Koszt ujemny pozostaje ręczny.");
    out.push({ ...(d.automatic === true && delta > 0 ? { automatic: true as const } : {}), var_id, delta, label: str(d.label) || `${delta > 0 ? "+" : ""}${delta} ${var_id}` });
  }
  return out.slice(0, 8);
}

export function sanitizeAction(raw: any, used: Set<string>, w: string[]): FlowActionDef | null {
  if (!raw || typeof raw !== "object" || !str(raw.label)) return null;
  const id = uniqueId(idOf(raw.id) || idOf(raw.label), used);
  const cost = num(raw.action_cost);
  const a: FlowActionDef = {
    id,
    label: str(raw.label),
    action_cost: cost !== undefined && cost >= 0 ? Math.floor(cost) : 1,
    steps: strings(raw.steps, 6),
    triggers: strings(raw.triggers, 6),
  };
  const deltas = sanitizeDeltas(raw.quick_deltas, w, `Akcja „${id}”`);
  if (deltas.length) a.quick_deltas = deltas;
  return a;
}

function sanitizeRounds(raw: any, w: string[]): FlowRounds {
  const r = raw && typeof raw === "object" ? raw : {};
  const mode = r.mode === "fixed_budget" ? "fixed_budget" : "manual_end";
  if (r.mode !== undefined && r.mode !== mode) w.push(`Nieznany tryb rund „${r.mode}”, użyto „manual_end”.`);
  const out: FlowRounds = {
    mode,
    turn_order: r.turn_order === "simultaneous" ? "simultaneous" : "sequential",
    first_player_rule: r.first_player_rule === "manual_pick" || r.first_player_rule === "fixed" ? r.first_player_rule : "rotate_clockwise",
  };
  const count = num(r.count);
  if (count !== undefined && count >= 1) out.count = Math.floor(count);
  if (Array.isArray(r.budgets_per_round)) {
    const list = r.budgets_per_round.map(num).filter((x: number | undefined): x is number => x !== undefined && x >= 0).map(Math.floor);
    if (list.length) out.budgets_per_round = list;
  }
  const apt = num(r.actions_per_turn);
  if (apt !== undefined && apt >= 1 && apt !== 1) out.actions_per_turn = Math.floor(apt);
  const q = str(r.end_game_question).replace(/\s+/g, " ");
  if (q) {
    if (q.length > END_GAME_QUESTION_MAX) w.push(`Pytanie o koniec gry przycięto do ${END_GAME_QUESTION_MAX} znaków.`);
    out.end_game_question = q.slice(0, END_GAME_QUESTION_MAX);
  }
  return out;
}

function sanitizeCards(raw: unknown, w: string[]): Record<string, FlowCard> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, FlowCard> = {};
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    const key = str(k);
    if (!key || !v || typeof v !== "object" || !str(v.name)) {
      w.push(`Pominięto kartę „${k}”.`);
      continue;
    }
    out[key] = { name: str(v.name), ...(idOf(v.action_id) ? { action_id: idOf(v.action_id) } : {}), ...(str(v.note) ? { note: str(v.note) } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}

export function sanitizeFlow(raw: unknown, w: string[] = []): GameFlowSpec | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, any>;
  const varIds = new Set<string>();
  const setupIds = new Set<string>();
  const actionIds = new Set<string>();
  const flow: GameFlowSpec = {
    version: 1,
    variables: (Array.isArray(r.variables) ? r.variables : []).map((v: any) => sanitizeVariable(v, varIds, w)).filter(Boolean) as FlowVariableDef[],
    setup: (Array.isArray(r.setup) ? r.setup : []).map((x: any) => sanitizeSetupRule(x, setupIds, w)).filter(Boolean) as SetupRule[],
    rounds: sanitizeRounds(r.rounds, w),
    turn_actions: (Array.isArray(r.turn_actions) ? r.turn_actions : []).map((a: any) => sanitizeAction(a, actionIds, w)).filter(Boolean) as FlowActionDef[],
    end_of_round: strings(r.end_of_round, 12),
    end_of_game: strings(r.end_of_game, 12),
  };
  const cards = sanitizeCards(r.cards, w);
  if (cards) flow.cards = cards;
  return flow;
}

export function sanitizeFlowPatch(raw: unknown, w: string[] = []): FlowPatch | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, any>;
  const out: FlowPatch = {};
  if (r.replace) {
    const f = sanitizeFlow(r.replace, w);
    if (f) out.replace = f;
  }
  const vIds = new Set<string>();
  const sIds = new Set<string>();
  const aIds = new Set<string>();
  const vars = (Array.isArray(r.add_variables) ? r.add_variables : []).map((v: any) => sanitizeVariable(v, vIds, w)).filter(Boolean) as FlowVariableDef[];
  if (vars.length) out.add_variables = vars;
  const setup = (Array.isArray(r.add_setup) ? r.add_setup : []).map((x: any) => sanitizeSetupRule(x, sIds, w)).filter(Boolean) as SetupRule[];
  if (setup.length) out.add_setup = setup;
  const actions = (Array.isArray(r.add_actions) ? r.add_actions : []).map((a: any) => sanitizeAction(a, aIds, w)).filter(Boolean) as FlowActionDef[];
  if (actions.length) out.add_actions = actions;
  const ext = (Array.isArray(r.extend_actions) ? r.extend_actions : [])
    .map((e: any) => {
      const action_id = idOf(e?.action_id);
      if (!action_id) return null;
      const x: NonNullable<FlowPatch["extend_actions"]>[number] = { action_id };
      const steps = strings(e.steps, 6);
      const triggers = strings(e.triggers, 6);
      const deltas = sanitizeDeltas(e.quick_deltas, w, `Rozszerzenie akcji „${action_id}”`);
      if (steps.length) x.steps = steps;
      if (triggers.length) x.triggers = triggers;
      if (deltas.length) x.quick_deltas = deltas;
      return x;
    })
    .filter(Boolean) as NonNullable<FlowPatch["extend_actions"]>;
  if (ext.length) out.extend_actions = ext;
  const eor = strings(r.add_end_of_round, 12);
  if (eor.length) out.add_end_of_round = eor;
  const eog = strings(r.add_end_of_game, 12);
  if (eog.length) out.add_end_of_game = eog;
  if (r.modify_rounds && typeof r.modify_rounds === "object") {
    const full = sanitizeRounds({ mode: "manual_end", ...r.modify_rounds }, w);
    const m: Partial<FlowRounds> = {};
    for (const k of Object.keys(r.modify_rounds) as (keyof FlowRounds)[]) if (full[k] !== undefined) (m as any)[k] = full[k];
    if (Object.keys(m).length) out.modify_rounds = m;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Nakłada FlowPatch na flow gry bazowej. Rzuca przy odwołaniu do nieistniejącej akcji lub braku flow. */
export function applyFlowPatch(base: GameFlowSpec | undefined, patch: FlowPatch, patchId: string): GameFlowSpec {
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  let f = patch.replace ? clone(patch.replace) : base ? clone(base) : undefined;
  if (!f) throw new Error(`Nakładka ${patchId}: gra bazowa nie ma Asystenta Rozgrywki (flow).`);
  const dup = (list: { id: string }[], id: string, what: string) => {
    if (list.some((x) => x.id === id)) throw new Error(`Nakładka ${patchId}: ${what} „${id}” już istnieje.`);
  };
  for (const v of patch.add_variables ?? []) {
    dup(f.variables, v.id, "zmienna");
    f.variables.push(clone(v));
  }
  for (const r of patch.add_setup ?? []) {
    dup(f.setup, r.id, "krok przygotowania");
    f.setup.push(clone(r));
  }
  for (const a of patch.add_actions ?? []) {
    dup(f.turn_actions, a.id, "akcja");
    f.turn_actions.push(clone(a));
  }
  for (const e of patch.extend_actions ?? []) {
    const a = f.turn_actions.find((x) => x.id === e.action_id);
    if (!a) throw new Error(`Nakładka ${patchId}: brak akcji „${e.action_id}”.`);
    if (e.steps) a.steps = [...a.steps, ...e.steps];
    if (e.triggers) a.triggers = [...a.triggers, ...e.triggers];
    if (e.quick_deltas) a.quick_deltas = [...(a.quick_deltas ?? []), ...clone(e.quick_deltas)];
  }
  if (patch.add_end_of_round) f.end_of_round = [...f.end_of_round, ...patch.add_end_of_round];
  if (patch.add_end_of_game) f.end_of_game = [...f.end_of_game, ...patch.add_end_of_game];
  if (patch.modify_rounds) f = { ...f, rounds: { ...f.rounds, ...clone(patch.modify_rounds) } };
  return f;
}
