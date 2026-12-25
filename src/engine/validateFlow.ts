// Deterministyczny walidator Asystenta Rozgrywki: spójność schematu + próbna runda (dry-run).
// Używany przy szablonach z pakietu, imporcie i (Etap 3) przy odpowiedziach AI.
import { calculateMatch } from "./calculate.ts";
import { dispatchFlow, EMPTY_PERSISTED, exportFlowToScoreSheet, initFlow } from "./flow.ts";
import type { FlowEvent, FlowState, GameFlowSpec, PersistedFlowState } from "./flowTypes.ts";
import type { GameManifest } from "./types.ts";

/** Twarde limity ergonomii przy stole („1–2 kliknięcia na turę”). */
export const FLOW_LIMITS = { maxActions: 6, maxSteps: 3, maxTriggers: 4, maxVariables: 24 };

export interface DryRunReport {
  ok: boolean;
  players: number;
  /** Liczba wykonanych zdarzeń w próbnej rundzie. */
  events: number;
  /** Zdarzenia i stan po każdej fazie (do podglądu „Przetestuj 1 rundę”). */
  log: string[];
}

export interface FlowValidation {
  errors: string[];
  warnings: string[];
  dry_run?: DryRunReport;
}

const ROUND_INPUT_MODULES = new Set(["round_tracker"]);
const NUMERIC_MODULES = new Set(["direct_sum", "ratio_multiplier", "penalty_and_caps", "tiered_table", "majority_ranking"]);

export function validateFlow(flow: GameFlowSpec, manifest: GameManifest, o: { dryRun?: boolean } = {}): FlowValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rows = new Map(manifest.rows.map((r) => [r.id, r]));
  const vars = new Map(flow.variables.map((v) => [v.id, v]));

  if (flow.version !== 1) errors.push(`Nieobsługiwana wersja flow: ${String(flow.version)}.`);
  const dupes = (ids: string[], what: string) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) errors.push(`Zduplikowane id ${what}: „${id}”.`);
      seen.add(id);
    }
  };
  dupes(flow.variables.map((v) => v.id), "zmiennej");
  dupes(flow.turn_actions.map((a) => a.id), "akcji");
  dupes(flow.setup.map((s) => s.id), "kroku przygotowania");

  // --- zmienne ---
  if (flow.variables.length > FLOW_LIMITS.maxVariables) warnings.push(`Dużo zmiennych (${flow.variables.length}); dolny pasek będzie długi.`);
  const mappedRows = new Map<string, string>();
  for (const v of flow.variables) {
    if (typeof v.min === "number" && v.initial < v.min) errors.push(`Zmienna „${v.id}”: wartość początkowa ${v.initial} poniżej min ${v.min}.`);
    if (typeof v.max === "number" && v.initial > v.max) errors.push(`Zmienna „${v.id}”: wartość początkowa ${v.initial} powyżej max ${v.max}.`);
    if (!v.maps_to_score_row) continue;
    const row = rows.get(v.maps_to_score_row);
    if (!row) {
      errors.push(`Zmienna „${v.id}”: wiersz punktacji „${v.maps_to_score_row}” nie istnieje.`);
      continue;
    }
    const key = `${row.id}:${v.score_part ?? "main"}`;
    if (mappedRows.has(key)) errors.push(`Wiersz „${row.id}” jest wypełniany przez dwie zmienne: „${mappedRows.get(key)}” i „${v.id}”.`);
    mappedRows.set(key, v.id);
    if (v.scope === "round") {
      if (!ROUND_INPUT_MODULES.has(row.module)) errors.push(`Zmienna rundowa „${v.id}” musi wskazywać wiersz rundowy (round_tracker), a „${row.id}” to ${row.module}.`);
      else {
        const sub = v.score_part === "penalty" ? row.params.penalty_module : (row.params.sub_module ?? "direct_sum");
        if (v.score_part === "penalty" && !row.params.penalty_module) errors.push(`Zmienna „${v.id}”: wiersz „${row.id}” nie ma kary w rundzie (penalty_module).`);
        else if (sub && !NUMERIC_MODULES.has(sub)) errors.push(`Zmienna „${v.id}”: punktacja rundy w „${row.id}” (${sub}) nie przyjmuje liczby.`);
        if (typeof row.params.rounds === "number" && typeof flow.rounds.count === "number" && row.params.rounds !== flow.rounds.count) {
          warnings.push(`Wiersz „${row.id}” ma ${row.params.rounds} rund, a przebieg gry ${flow.rounds.count}.`);
        }
      }
    } else {
      if (ROUND_INPUT_MODULES.has(row.module)) errors.push(`Zmienna „${v.id}” (${v.scope}) wskazuje wiersz rundowy „${row.id}”: użyj zasięgu round.`);
      else if (!NUMERIC_MODULES.has(row.module)) errors.push(`Zmienna „${v.id}”: wiersz „${row.id}” (${row.module}) nie przyjmuje liczby.`);
      if (v.score_part) warnings.push(`Zmienna „${v.id}”: score_part działa tylko dla zmiennych rundowych.`);
    }
  }

  // --- przygotowanie ---
  for (const r of flow.setup) {
    if (r.kind !== "sum_budget") continue;
    if (!r.variable_ids?.length) errors.push(`Krok „${r.id}”: reguła sumy bez zmiennych.`);
    if (typeof r.target_sum !== "number") errors.push(`Krok „${r.id}”: brak docelowej sumy.`);
    for (const id of r.variable_ids ?? []) {
      const v = vars.get(id);
      if (!v) errors.push(`Krok „${r.id}”: zmienna „${id}” nie istnieje.`);
      else if (v.scope !== "player") errors.push(`Krok „${r.id}”: zmienna „${id}” musi mieć zasięg player.`);
    }
  }

  // --- rundy ---
  const R = flow.rounds;
  if (R.mode === "fixed_budget") {
    if (!R.budgets_per_round?.length) errors.push("Tryb fixed_budget wymaga budżetów akcji (budgets_per_round).");
    else {
      if (typeof R.count === "number" && R.budgets_per_round.length !== R.count) errors.push(`Liczba budżetów (${R.budgets_per_round.length}) nie zgadza się z liczbą rund (${R.count}).`);
      if (R.budgets_per_round.some((b) => b <= 0)) errors.push("Budżet akcji w każdej rundzie musi być dodatni.");
    }
  } else if (R.budgets_per_round?.length) {
    warnings.push("Budżety akcji są ignorowane w trybie manual_end.");
  }
  if (R.end_game_question && typeof R.count === "number") {
    warnings.push("Pytanie o koniec gry (end_game_question) nie zostanie pokazane: gra ma stałą liczbę rund.");
  }

  // --- akcje ---
  if (!flow.turn_actions.length && R.turn_order === "sequential") errors.push("Brak akcji w turze.");
  if (flow.turn_actions.length > FLOW_LIMITS.maxActions) errors.push(`Za dużo akcji w turze (${flow.turn_actions.length}); limit to ${FLOW_LIMITS.maxActions}.`);
  for (const a of flow.turn_actions) {
    if (a.steps.length > FLOW_LIMITS.maxSteps) errors.push(`Akcja „${a.id}”: ${a.steps.length} kroków; limit to ${FLOW_LIMITS.maxSteps}.`);
    if (a.triggers.length > FLOW_LIMITS.maxTriggers) warnings.push(`Akcja „${a.id}”: ${a.triggers.length} przypomnień; czytelniej jest do ${FLOW_LIMITS.maxTriggers}.`);
    for (const d of a.quick_deltas ?? []) {
      const v = vars.get(d.var_id);
      if (!v) errors.push(`Akcja „${a.id}”: szybki przycisk „${d.label}” wskazuje nieistniejącą zmienną „${d.var_id}”.`);
    }
  }
  if (R.mode === "fixed_budget" && R.budgets_per_round?.length && flow.turn_actions.length) {
    const cheapest = Math.min(...flow.turn_actions.map((a) => a.action_cost));
    if (cheapest === 0) errors.push("Akcja o koszcie 0 przy budżecie akcji: runda mogłaby się nigdy nie skończyć.");
    if (cheapest > Math.min(...R.budgets_per_round)) errors.push("Żadnej akcji nie da się wykonać przy najmniejszym budżecie.");
  }
  for (const [key, card] of Object.entries(flow.cards ?? {})) {
    if (card.action_id && !flow.turn_actions.some((a) => a.id === card.action_id)) errors.push(`Karta „${key}”: akcja „${card.action_id}” nie istnieje.`);
  }

  const result: FlowValidation = { errors, warnings };
  if (o.dryRun !== false && !errors.length) {
    const dry = dryRun(flow, manifest);
    result.dry_run = dry.report;
    errors.push(...dry.errors);
  }
  return result;
}

/**
 * Próbna runda: najtańsza akcja do wyczerpania budżetu (fixed_budget) albo N tur (manual_end
 * i tury jednoczesne), każdy szybki przycisk raz, zamknięcie rundy, koniec gry, eksport do
 * punktacji i przeliczenie arkusza przez silnik punktacji.
 */
export function dryRun(flow: GameFlowSpec, manifest: GameManifest): { report: DryRunReport; errors: string[] } {
  const errors: string[] = [];
  const log: string[] = [];
  const nPlayers = Math.max(2, Math.min(manifest.meta.players.min, 4));
  const players = Array.from({ length: nPlayers }, (_, i) => `p${i + 1}`);
  let persisted: PersistedFlowState = EMPTY_PERSISTED;
  let state: FlowState = initFlow(flow, players);
  const send = (e: FlowEvent): boolean => {
    const r = dispatchFlow(flow, players, persisted, e, state);
    persisted = r.persisted;
    state = r.state;
    if (!r.ok) errors.push(`Próbna runda: ${e.type} odrzucone (${r.error.message})`);
    return r.ok;
  };
  const checkBounds = (when: string) => {
    for (const v of flow.variables) {
      const values = v.scope === "global" ? [state.global_vars[v.id]] : players.map((p) => state.player_vars[p][v.id]);
      for (const x of values) {
        if (!Number.isFinite(x) || (typeof v.min === "number" && x < v.min) || (typeof v.max === "number" && x > v.max)) {
          errors.push(`Próbna runda (${when}): zmienna „${v.id}” poza zakresem (${x}).`);
          return;
        }
      }
    }
  };

  // 1. Przygotowanie: reguły sumy spełniamy, wpisując całą sumę do pierwszej zmiennej.
  for (const r of flow.setup) {
    if (r.kind !== "sum_budget" || !r.variable_ids?.length || typeof r.target_sum !== "number") continue;
    for (const p of players) {
      const first = r.variable_ids[0];
      const now = r.variable_ids.reduce((acc, id) => acc + (state.player_vars[p][id] ?? 0), 0);
      if (now !== r.target_sum) send({ type: "ADJUST_VAR", varId: first, delta: r.target_sum - now, playerId: p });
    }
  }
  if (!send({ type: "COMPLETE_SETUP", firstPlayerId: players[0] })) return { report: { ok: false, players: nPlayers, events: persisted.events.length, log }, errors };
  log.push(`Przygotowanie: ${flow.setup.length} kroków, zaczyna ${players[0]}.`);

  // 2. Runda.
  const cheapest = [...flow.turn_actions].sort((a, b) => a.action_cost - b.action_cost)[0];
  const limit = 500;
  let steps = 0;
  if (flow.rounds.turn_order === "simultaneous") {
    const turns = flow.rounds.mode === "fixed_budget" ? (flow.rounds.budgets_per_round?.[0] ?? 1) : 3;
    for (let t = 0; t < turns && state.phase === "playing"; t++) {
      if (cheapest) send({ type: "PERFORM_ACTION", actionId: cheapest.id, playerId: players[0] });
      send({ type: "END_TURN" });
      steps++;
    }
  } else if (flow.rounds.mode === "fixed_budget") {
    while (state.phase === "playing" && steps++ < limit) {
      if (!send({ type: "PERFORM_ACTION", actionId: cheapest.id })) break;
    }
    if (state.phase !== "round_end") errors.push(`Próbna runda: runda nie zakończyła się po ${Math.min(steps, limit)} akcjach.`);
  } else {
    const turns = 3 * nPlayers;
    for (let t = 0; t < turns && state.phase === "playing"; t++) {
      if (!send({ type: "PERFORM_ACTION", actionId: cheapest.id })) break;
      steps++;
    }
  }
  log.push(`Runda 1: ${steps} tur, akcja próbna „${cheapest?.label ?? "—"}”.`);
  checkBounds("po turach");

  // 3. Każdy szybki przycisk raz (dla pierwszego gracza) — także w fazie końca rundy.
  let deltas = 0;
  for (const a of flow.turn_actions) for (const d of a.quick_deltas ?? []) if (!d.automatic && send({ type: "ADJUST_VAR", varId: d.var_id, delta: d.delta, playerId: players[0] })) deltas++;
  if (deltas) log.push(`Szybkie przyciski: ${deltas}.`);
  checkBounds("po szybkich przyciskach");

  // 4. Zamknięcie rundy i koniec gry.
  send({ type: "END_ROUND", nextFirstPlayerId: flow.rounds.first_player_rule === "manual_pick" ? players[1] : undefined });
  log.push(`Koniec rundy: ${flow.end_of_round.length} punktów checklisty; ${state.phase === "game_end" ? "to była ostatnia runda" : `runda ${state.round}, zaczyna ${state.player_ids[state.current_player_index]}`}.`);
  checkBounds("po końcu rundy");
  send({ type: "FINISH_GAME" });

  // 5. Mostek do punktacji: wynik musi dać się policzyć.
  try {
    const inputs = exportFlowToScoreSheet(flow, state, manifest);
    const res = calculateMatch({ match_id: "dry-run", date: "", players: players.map((id) => ({ id, name: id })), active_patch_ids: [], inputs }, manifest);
    const bad = players.filter((p) => !Number.isFinite(res.totals[p]));
    if (bad.length) errors.push("Próbna runda: arkusz punktacji po eksporcie daje nieprawidłowe sumy.");
    const filled = new Set(Object.values(inputs).flatMap((x) => Object.keys(x)));
    log.push(`Eksport do punktacji: ${filled.size} wierszy, sumy ${players.map((p) => res.totals[p]).join(" / ")}.`);
  } catch (e) {
    errors.push(`Próbna runda: eksport do punktacji nie powiódł się (${(e as Error).message}).`);
  }

  return { report: { ok: errors.length === 0, players: nPlayers, events: persisted.events.length, log }, errors };
}
