// Silnik Klocków: deterministyczny automat stanów tury oparty na liście zdarzeń.
// Stan nigdy nie jest zapisywany: replayFlow(spec, gracze, zdarzenia) zawsze daje ten sam wynik.
// UNDO = usunięcie ostatniego zdarzenia i ponowne przeliczenie. Bez DOM i bez Node.
import type {
  FlowError,
  FlowEvent,
  FlowResult,
  FlowState,
  FlowVariableDef,
  GameFlowSpec,
  PersistedFlowState,
  RecordedFlowEvent,
} from "./flowTypes.ts";
import type { GameManifest, MatchState, Row } from "./types.ts";

export const EMPTY_PERSISTED: PersistedFlowState = { version: 1, events: [] };

class FlowRejection extends Error {
  readonly error: FlowError;
  constructor(code: FlowError["code"], message: string) {
    super(message);
    this.error = { code, message };
  }
}

const reject = (code: FlowError["code"], message: string): never => {
  throw new FlowRejection(code, message);
};

function clamp(v: number, def: FlowVariableDef): number {
  let x = v;
  if (typeof def.min === "number") x = Math.max(def.min, x);
  if (typeof def.max === "number") x = Math.min(def.max, x);
  return x;
}

function budgetFor(spec: GameFlowSpec, round: number): number {
  const list = spec.rounds.budgets_per_round ?? [];
  if (!list.length) return 0;
  return list[Math.min(round, list.length) - 1];
}

function isLastRound(spec: GameFlowSpec, round: number): boolean {
  return typeof spec.rounds.count === "number" && round >= spec.rounds.count;
}

function cloneState(s: FlowState): FlowState {
  return {
    ...s,
    player_ids: [...s.player_ids],
    budgets: { ...s.budgets },
    global_vars: { ...s.global_vars },
    player_vars: Object.fromEntries(Object.entries(s.player_vars).map(([k, v]) => [k, { ...v }])),
    round_archive: Object.fromEntries(Object.entries(s.round_archive).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([x, a]) => [x, [...a]]))])),
    action_counts: Object.fromEntries(Object.entries(s.action_counts).map(([k, v]) => [k, { ...v }])),
    last_action: s.last_action ? { ...s.last_action, triggers: [...s.last_action.triggers] } : null,
  };
}

/** Stan początkowy (faza setup). Kolejność graczy = kolejność przy stole. */
export function initFlow(spec: GameFlowSpec, playerIds: string[]): FlowState {
  if (!playerIds.length) throw new Error("Asystent wymaga co najmniej jednego gracza.");
  const global_vars: Record<string, number> = {};
  const player_vars: Record<string, Record<string, number>> = {};
  const round_archive: Record<string, Record<string, number[]>> = {};
  const action_counts: Record<string, Record<string, number>> = {};
  for (const v of spec.variables) if (v.scope === "global") global_vars[v.id] = v.initial;
  for (const pid of playerIds) {
    player_vars[pid] = {};
    round_archive[pid] = {};
    action_counts[pid] = {};
    for (const v of spec.variables) {
      if (v.scope !== "global") player_vars[pid][v.id] = v.initial;
      if (v.scope === "round") round_archive[pid][v.id] = [];
    }
  }
  return {
    phase: "setup",
    player_ids: [...playerIds],
    round: 1,
    first_player_index: 0,
    current_player_index: 0,
    turn: 1,
    actions_this_turn: 0,
    round_activity: 0,
    budgets: Object.fromEntries(playerIds.map((p) => [p, budgetFor(spec, 1)])),
    global_vars,
    player_vars,
    round_archive,
    action_counts,
    last_action: null,
    event_count: 0,
  };
}

// ---------- pomocnicze reguły ----------

export interface SetupCheck {
  ruleId: string;
  label: string;
  playerId: string;
  sum: number;
  target: number;
}

/** Niespełnione reguły sum_budget (np. karty + pożywienie ≠ 5). */
export function setupProblems(spec: GameFlowSpec, s: FlowState): SetupCheck[] {
  const out: SetupCheck[] = [];
  for (const rule of spec.setup) {
    if (rule.kind !== "sum_budget" || !rule.variable_ids?.length || typeof rule.target_sum !== "number") continue;
    for (const pid of s.player_ids) {
      const sum = rule.variable_ids.reduce((acc, id) => acc + (s.player_vars[pid]?.[id] ?? s.global_vars[id] ?? 0), 0);
      if (sum !== rule.target_sum) out.push({ ruleId: rule.id, label: rule.label, playerId: pid, sum, target: rule.target_sum });
    }
  }
  return out;
}

function playerIndex(s: FlowState, pid: string | undefined): number {
  if (pid === undefined) return -1;
  const i = s.player_ids.indexOf(pid);
  if (i < 0) reject("unknown_player", `Nieznany gracz: ${pid}.`);
  return i;
}

/** Następny gracz z niezerowym budżetem (fixed_budget) albo po prostu następny (manual_end). */
function nextPlayerIndex(spec: GameFlowSpec, s: FlowState, from: number): number {
  const n = s.player_ids.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (spec.rounds.mode !== "fixed_budget" || s.budgets[s.player_ids[i]] > 0) return i;
  }
  return from;
}

function allBudgetsSpent(s: FlowState): boolean {
  return Object.values(s.budgets).every((b) => b <= 0);
}

/** Po zmianie budżetów: koniec rundy albo przejście tury do gracza, który ma jeszcze akcje. */
function afterBudgetChange(spec: GameFlowSpec, s: FlowState): void {
  if (spec.rounds.mode !== "fixed_budget" || s.phase !== "playing") return;
  if (allBudgetsSpent(s)) {
    s.phase = "round_end";
    return;
  }
  if (spec.rounds.turn_order === "sequential" && s.budgets[s.player_ids[s.current_player_index]] <= 0) {
    s.current_player_index = nextPlayerIndex(spec, s, s.current_player_index);
    s.actions_this_turn = 0;
    s.turn++;
  }
}

function passTurn(spec: GameFlowSpec, s: FlowState): void {
  s.current_player_index = nextPlayerIndex(spec, s, s.current_player_index);
  s.actions_this_turn = 0;
  s.turn++;
}

function archiveRound(spec: GameFlowSpec, s: FlowState): void {
  for (const pid of s.player_ids) {
    for (const v of spec.variables) {
      if (v.scope !== "round") continue;
      const arch = s.round_archive[pid][v.id];
      arch[s.round - 1] = s.player_vars[pid][v.id];
      s.player_vars[pid][v.id] = v.initial;
    }
  }
}

function findVar(spec: GameFlowSpec, id: string): FlowVariableDef {
  const v = spec.variables.find((x) => x.id === id);
  if (!v) reject("unknown_var", `Nieznana zmienna: ${id}.`);
  return v!;
}

// ---------- reduktor ----------

const ACTIVE: FlowState["phase"][] = ["setup", "playing", "round_end", "game_end"];

/** Stosuje jedno zdarzenie. Zwraca nowy stan albo rzuca FlowRejection (stan wejściowy bez zmian). */
export function applyFlowEvent(spec: GameFlowSpec, state: FlowState, event: RecordedFlowEvent): FlowState {
  const s = cloneState(state);
  const n = s.player_ids.length;
  switch (event.type) {
    case "COMPLETE_SETUP": {
      if (s.phase !== "setup") reject("wrong_phase", "Przygotowanie gry jest już zakończone.");
      const problems = setupProblems(spec, s);
      if (problems.length) {
        const p = problems[0];
        reject("setup_invalid", `${p.label}: suma ${p.sum} zamiast ${p.target}${problems.length > 1 ? ` (i ${problems.length - 1} więcej)` : ""}.`);
      }
      if (event.firstPlayerId !== undefined) s.first_player_index = playerIndex(s, event.firstPlayerId);
      else if (spec.rounds.first_player_rule === "manual_pick" && n > 1) reject("first_player_required", "Wybierz gracza, który zaczyna.");
      s.current_player_index = s.first_player_index;
      s.phase = "playing";
      s.turn = 1;
      s.actions_this_turn = 0;
      break;
    }
    case "PERFORM_ACTION": {
      if (s.phase !== "playing") reject("wrong_phase", s.phase === "round_end" ? "Runda się skończyła: zamknij ją." : "Teraz nie można wykonywać akcji.");
      const action = spec.turn_actions.find((a) => a.id === event.actionId);
      if (!action) return reject("unknown_action", `Nieznana akcja: ${event.actionId}.`);
      const simultaneous = spec.rounds.turn_order === "simultaneous";
      const actorIndex = event.playerId !== undefined ? playerIndex(s, event.playerId) : simultaneous ? -1 : s.current_player_index;
      if (actorIndex < 0) reject("unknown_player", "Przy turach jednoczesnych podaj gracza, który wykonuje akcję.");
      if (!simultaneous && actorIndex !== s.current_player_index) reject("wrong_phase", `Teraz tura gracza ${s.player_ids[s.current_player_index]}.`);
      const pid = s.player_ids[actorIndex];
      if (spec.rounds.mode === "fixed_budget" && !simultaneous) {
        if (s.budgets[pid] < action.action_cost) reject("no_budget", `Za mało akcji (zostało ${s.budgets[pid]}, potrzeba ${action.action_cost}).`);
        s.budgets[pid] -= action.action_cost;
      }
      // Rozlicz efekt przed zmianą gracza w tym samym zdarzeniu, także po skanie karty.
      for (const effect of action.quick_deltas ?? []) {
        if (effect.automatic !== true || !(effect.delta > 0)) continue;
        const def = findVar(spec, effect.var_id);
        const values = def.scope === "global" ? s.global_vars : s.player_vars[pid];
        values[def.id] = clamp(values[def.id] + effect.delta, def);
      }
      s.action_counts[pid][action.id] = (s.action_counts[pid][action.id] ?? 0) + 1;
      s.round_activity++;
      s.last_action = { playerId: pid, actionId: action.id, triggers: [...action.triggers] };
      if (!simultaneous) {
        s.actions_this_turn++;
        const perTurn = spec.rounds.actions_per_turn ?? 1;
        if (spec.rounds.mode === "fixed_budget" && allBudgetsSpent(s)) s.phase = "round_end";
        else if (s.actions_this_turn >= perTurn || (spec.rounds.mode === "fixed_budget" && s.budgets[pid] <= 0)) passTurn(spec, s);
      }
      break;
    }
    case "CHECK_TRIGGER": {
      const action = s.last_action;
      if (!action || (s.phase !== "playing" && s.phase !== "round_end"))
        return reject("wrong_phase", "Wybierz akcję.");
      if (!Number.isInteger(event.index) || event.index < 0 || event.index >= action.triggers.length || typeof event.checked !== "boolean")
        return reject("unknown_action", "Nieznane przypomnienie.");
      const checked = new Set(action.checked);
      if (event.checked) checked.add(event.index);
      else checked.delete(event.index);
      action.checked = [...checked];
      break;
    }
    case "ADJUST_VAR": {
      if (!ACTIVE.includes(s.phase)) reject("wrong_phase", "Gra jest zakończona.");
      const def = findVar(spec, event.varId);
      if (s.phase !== "setup") s.round_activity++;
      if (def.scope === "global") {
        s.global_vars[def.id] = clamp(s.global_vars[def.id] + event.delta, def);
      } else {
        // Domyślnie gracz z turą; szybkie przyciski po akcji podają gracza jawnie (last_action.playerId).
        const idx = event.playerId !== undefined ? playerIndex(s, event.playerId) : s.current_player_index;
        const pid = s.player_ids[idx];
        s.player_vars[pid][def.id] = clamp(s.player_vars[pid][def.id] + event.delta, def);
      }
      break;
    }
    case "ADJUST_BUDGET": {
      if (spec.rounds.mode !== "fixed_budget") reject("wrong_phase", "Ta gra nie ma budżetu akcji.");
      if (s.phase !== "playing" && s.phase !== "round_end") reject("wrong_phase", "Budżet można zmienić tylko w trakcie rundy.");
      const idx = playerIndex(s, event.playerId);
      const pid = s.player_ids[idx];
      s.budgets[pid] = Math.max(0, s.budgets[pid] + event.delta);
      // Dodatkowa akcja po wyczerpaniu budżetów wraca do gry.
      if (s.phase === "round_end" && !allBudgetsSpent(s)) {
        s.phase = "playing";
        s.current_player_index = idx;
        s.actions_this_turn = 0;
      }
      afterBudgetChange(spec, s);
      break;
    }
    case "END_TURN": {
      if (s.phase !== "playing") reject("wrong_phase", "Teraz nie ma tury do zakończenia.");
      if (spec.rounds.turn_order === "simultaneous") {
        // „Następna tura (wszyscy)”: każdy gracz zużywa 1 akcję.
        if (spec.rounds.mode === "fixed_budget") for (const pid of s.player_ids) s.budgets[pid] = Math.max(0, s.budgets[pid] - 1);
        s.turn++;
        s.round_activity++;
        if (spec.rounds.mode === "fixed_budget" && allBudgetsSpent(s)) s.phase = "round_end";
      } else {
        // Pas: gracz kończy turę bez (kolejnej) akcji.
        passTurn(spec, s);
      }
      s.last_action = null;
      break;
    }
    case "END_ROUND": {
      if (s.phase !== "playing" && s.phase !== "round_end") reject("wrong_phase", "Teraz nie ma rundy do zamknięcia.");
      archiveRound(spec, s);
      s.last_action = null;
      if (isLastRound(spec, s.round) || event.last) {
        s.phase = "game_end";
        break;
      }
      const rule = spec.rounds.first_player_rule;
      if (event.nextFirstPlayerId !== undefined) s.first_player_index = playerIndex(s, event.nextFirstPlayerId);
      else if (rule === "rotate_clockwise") s.first_player_index = (s.first_player_index + 1) % n;
      else if (rule === "manual_pick" && n > 1) reject("first_player_required", "Wybierz gracza, który zaczyna następną rundę.");
      s.round++;
      s.turn = 1;
      s.actions_this_turn = 0;
      s.round_activity = 0;
      s.current_player_index = s.first_player_index;
      for (const pid of s.player_ids) s.budgets[pid] = budgetFor(spec, s.round);
      s.phase = "playing";
      break;
    }
    case "FINISH_GAME": {
      if (s.phase === "setup" || s.phase === "finished") reject("wrong_phase", s.phase === "setup" ? "Gra jeszcze się nie zaczęła." : "Gra jest już zakończona.");
      // Gra przerwana w trakcie rundy: ta runda trafia do archiwum, o ile coś się w niej wydarzyło
      // (pusta, dopiero rozpoczęta runda nie dopisuje zer do arkusza).
      if ((s.phase === "playing" || s.phase === "round_end") && s.round_activity > 0) archiveRound(spec, s);
      s.phase = "finished";
      s.last_action = null;
      break;
    }
    case "CARD_SCANNED": {
      const card = spec.cards?.[event.cardId] ?? (event.rawUid ? spec.cards?.[event.rawUid] : undefined);
      if (!card) return reject("unknown_card", `Nieznana karta: ${event.cardId}.`);
      if (!card.action_id) reject("unknown_action", `Karta „${card.name}” nie jest powiązana z akcją.`);
      return applyFlowEvent(spec, state, { type: "PERFORM_ACTION", actionId: card.action_id! });
    }
  }
  s.event_count = state.event_count + 1;
  return s;
}

/** Przelicza stan z listy zdarzeń. Zdarzenie, którego nie da się zastosować (np. po edycji szablonu), jest pomijane. */
export function replayFlow(spec: GameFlowSpec, playerIds: string[], events: readonly RecordedFlowEvent[]): { state: FlowState; skipped: number[] } {
  let state = initFlow(spec, playerIds);
  const skipped: number[] = [];
  events.forEach((e, i) => {
    try {
      state = applyFlowEvent(spec, state, e);
    } catch (err) {
      if (!(err instanceof FlowRejection)) throw err;
      skipped.push(i);
    }
  });
  return { state, skipped };
}

/**
 * Jedna szyna zdarzeń: przyjmuje zdarzenie (z ekranu albo z czytnika kart), dopisuje je do listy
 * i zwraca nowy stan. Odrzucone zdarzenie nie trafia do listy. UNDO usuwa ostatni wpis.
 */
export function dispatchFlow(spec: GameFlowSpec, playerIds: string[], persisted: PersistedFlowState, event: FlowEvent, current?: FlowState): FlowResult {
  const now = current ?? replayFlow(spec, playerIds, persisted.events).state;
  if (event.type === "UNDO") return undoLastEvent(spec, playerIds, persisted, now);
  try {
    const state = applyFlowEvent(spec, now, event);
    return { ok: true, state, persisted: { version: 1, events: [...persisted.events, event] } };
  } catch (err) {
    if (!(err instanceof FlowRejection)) throw err;
    return { ok: false, state: now, persisted, error: err.error };
  }
}

export function undoLastEvent(spec: GameFlowSpec, playerIds: string[], persisted: PersistedFlowState, current?: FlowState): FlowResult {
  if (!persisted.events.length) {
    const state = current ?? initFlow(spec, playerIds);
    return { ok: false, state, persisted, error: { code: "nothing_to_undo", message: "Nie ma czego cofnąć." } };
  }
  const events = persisted.events.slice(0, -1);
  return { ok: true, state: replayFlow(spec, playerIds, events).state, persisted: { version: 1, events } };
}

// ---------- mostek do arkusza punktacji ----------

function rowValue(row: Row, value: number): unknown {
  if (row.module === "direct_sum" && row.params.input_mode !== "single") return [value];
  if (row.module === "tiered_table" && row.params.mode === "multi_instance") return [value];
  return value;
}

/**
 * Wartości startowe arkusza punktacji: inputs[playerId][rowId]. Zmienne player/global trafiają
 * do zwykłych wierszy, zmienne round do kolejnych wpisów wiersza rundowego (z archiwum rund).
 * Wynik można dowolnie poprawić w arkuszu; to tylko wstępne wypełnienie.
 */
export function exportFlowToScoreSheet(spec: GameFlowSpec, state: FlowState, manifest: GameManifest): MatchState["inputs"] {
  const out: MatchState["inputs"] = Object.fromEntries(state.player_ids.map((p) => [p, {}]));
  const rows = new Map(manifest.rows.map((r) => [r.id, r]));
  for (const v of spec.variables) {
    const row = v.maps_to_score_row ? rows.get(v.maps_to_score_row) : undefined;
    if (!row) continue;
    for (const pid of state.player_ids) {
      if (v.scope === "round") {
        if (row.module !== "round_tracker") continue;
        const values = state.round_archive[pid]?.[v.id] ?? [];
        const withPenalty = !!row.params.penalty_module;
        const prev = Array.isArray(out[pid][row.id]) ? (out[pid][row.id] as unknown[]) : [];
        const entries = values.map((val, r) => {
          if (!withPenalty) return val;
          const cur = prev[r] && typeof prev[r] === "object" ? (prev[r] as Record<string, unknown>) : {};
          return { ...cur, [v.score_part ?? "main"]: val };
        });
        out[pid][row.id] = entries;
      } else {
        const value = v.scope === "global" ? state.global_vars[v.id] : state.player_vars[pid]?.[v.id];
        if (typeof value === "number") out[pid][row.id] = rowValue(row, value);
      }
    }
  }
  return out;
}

/** Zmienne dostępne do szybkiej korekty w danej fazie (dolny pasek). */
export function visibleVariables(spec: GameFlowSpec, s: FlowState): FlowVariableDef[] {
  if (s.phase === "setup") {
    const setupIds = new Set(spec.setup.flatMap((r) => r.variable_ids ?? []));
    return spec.variables.filter((v) => setupIds.has(v.id) || v.scope !== "round");
  }
  return spec.variables;
}
