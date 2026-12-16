// Model ekranu Asystenta Rozgrywki: co pokazać w danej fazie i jakie zdarzenie wysłać po kliknięciu.
// Bez DOM i bez IndexedDB (testy w Node). Widok: flowView.ts, szyna zdarzeń: App.flowEvent().
import type { FlowEvent, FlowState, FlowVariableDef, GameFlowSpec, Player } from "../engine/index.ts";
import { setupProblems, visibleVariables } from "../engine/index.ts";
import * as M from "./match.ts";

export const DEFAULT_END_GAME_QUESTION = "Czy to była ostatnia runda?";

const nameOf = (players: Player[], pid: string | undefined): string => players.find((p) => p.id === pid)?.name ?? "";

/** Górny pasek, np. „Runda 1/4 · Tura: Ania · Pozostało: 8 akcji”. */
export function statusLine(spec: GameFlowSpec, s: FlowState, players: Player[]): string {
  if (s.phase === "setup") return "Przygotowanie gry";
  if (s.phase === "finished") return "Gra zakończona";
  if (s.phase === "game_end") return "Koniec gry: punktacja końcowa";
  const R = spec.rounds;
  const parts = [typeof R.count === "number" ? `Runda ${s.round}/${R.count}` : `Runda ${s.round}`];
  if (s.phase === "round_end") return `${parts[0]} · koniec rundy`;
  if (R.turn_order === "simultaneous") {
    parts.push(`Tura ${s.turn}`);
    if (R.mode === "fixed_budget") parts.push(`Pozostało: ${actionsWord(Math.max(0, ...Object.values(s.budgets)))}`);
  } else {
    const pid = s.player_ids[s.current_player_index];
    parts.push(`Tura: ${nameOf(players, pid)}`);
    if (R.mode === "fixed_budget") parts.push(`Pozostało: ${actionsWord(s.budgets[pid] ?? 0)}`);
  }
  return parts.join(" · ");
}

/** 1 akcja, 2–4 akcje, 5+ akcji (z wyjątkiem 12–14). */
export function actionsWord(n: number): string {
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return `${n} ${n === 1 ? "akcja" : few ? "akcje" : "akcji"}`;
}

/** Gracz, którego dotyczą przyciski akcji (tura sekwencyjna) albo wybrany na ekranie (tury jednoczesne). */
export function actingPlayer(spec: GameFlowSpec, s: FlowState, chosen: string | null): string {
  if (spec.rounds.turn_order === "simultaneous") return chosen && s.player_ids.includes(chosen) ? chosen : s.player_ids[0];
  return s.player_ids[s.current_player_index];
}

export interface ActionButton {
  id: string;
  label: string;
  cost: number;
  steps: string[];
  disabled: boolean;
  event: FlowEvent;
}

export function actionButtons(spec: GameFlowSpec, s: FlowState, chosen: string | null): ActionButton[] {
  const simultaneous = spec.rounds.turn_order === "simultaneous";
  const pid = actingPlayer(spec, s, chosen);
  return spec.turn_actions.map((a) => ({
    id: a.id,
    label: a.label,
    cost: a.action_cost,
    steps: a.steps,
    disabled: s.phase !== "playing" || (spec.rounds.mode === "fixed_budget" && !simultaneous && (s.budgets[pid] ?? 0) < a.action_cost),
    event: simultaneous ? { type: "PERFORM_ACTION", actionId: a.id, playerId: pid } : { type: "PERFORM_ACTION", actionId: a.id },
  }));
}

export type VarTone = "main" | "penalty" | null;

/** Mur (main) na zielono, podłoga (penalty) na czerwono; zwykłe zmienne bez koloru. */
export function varTone(def: FlowVariableDef): VarTone {
  return def.score_part ?? null;
}

/** Wartość do wyświetlenia: kara z minusem (np. podłoga „−3”). */
export function formatVar(def: FlowVariableDef, value: number): string {
  return def.score_part === "penalty" && value > 0 ? `−${value}` : String(value);
}

export interface VarCell {
  def: FlowVariableDef;
  /** null = zmienna stołu (global). */
  playerId: string | null;
  value: number;
  text: string;
  tone: VarTone;
  canDec: boolean;
  canInc: boolean;
}

export function varCell(def: FlowVariableDef, s: FlowState, playerId: string | null): VarCell {
  const value = playerId === null ? (s.global_vars[def.id] ?? def.initial) : (s.player_vars[playerId]?.[def.id] ?? def.initial);
  return {
    def,
    playerId,
    value,
    text: formatVar(def, value),
    tone: varTone(def),
    canDec: typeof def.min !== "number" || value > def.min,
    canInc: typeof def.max !== "number" || value < def.max,
  };
}

/** Zdarzenie przycisku −/+ (gracz zawsze podany jawnie: korekta nie zależy od tego, kto ma turę). */
export function adjustEvent(cell: VarCell, delta: number): FlowEvent {
  return cell.playerId === null ? { type: "ADJUST_VAR", varId: cell.def.id, delta } : { type: "ADJUST_VAR", varId: cell.def.id, delta, playerId: cell.playerId };
}

export interface QuickButton {
  label: string;
  tone: VarTone;
  /** Bieżąca wartość zmiennej gracza po poprzednich kliknięciach, np. „jaja: 3”. */
  current: string;
  disabled: boolean;
  event: FlowEvent;
}

export interface LastActionCard {
  playerId: string;
  playerName: string;
  label: string;
  triggers: string[];
  quick: QuickButton[];
}

/** Karta „ostatnia akcja”: przypomnienia i szybkie przyciski dla gracza, który ją wykonał. */
export function lastActionCard(spec: GameFlowSpec, s: FlowState, players: Player[]): LastActionCard | null {
  const la = s.last_action;
  if (!la) return null;
  const action = spec.turn_actions.find((a) => a.id === la.actionId);
  if (!action) return null;
  const quick: QuickButton[] = [];
  for (const d of action.quick_deltas ?? []) {
    const def = spec.variables.find((v) => v.id === d.var_id);
    if (!def) continue;
    const cell = varCell(def, s, def.scope === "global" ? null : la.playerId);
    quick.push({
      label: d.label,
      tone: varTone(def),
      current: `${def.label}: ${cell.text}`,
      disabled: d.delta < 0 ? !cell.canDec : !cell.canInc,
      event: def.scope === "global" ? { type: "ADJUST_VAR", varId: def.id, delta: d.delta } : { type: "ADJUST_VAR", varId: def.id, delta: d.delta, playerId: la.playerId },
    });
  }
  return { playerId: la.playerId, playerName: nameOf(players, la.playerId), label: action.label, triggers: la.triggers, quick };
}

/** Zmienne do korekty w danej fazie: najpierw stołu, potem graczy (round tylko w trakcie i na końcu rundy). */
export function correctionVars(spec: GameFlowSpec, s: FlowState): { global: FlowVariableDef[]; player: FlowVariableDef[] } {
  const vars = visibleVariables(spec, s).filter((v) => !(s.phase === "game_end" && v.scope === "round"));
  return { global: vars.filter((v) => v.scope === "global"), player: vars.filter((v) => v.scope !== "global") };
}

/** Zmienne rundowe do wpisania przy zamykaniu rundy (np. cel rundy, mur i podłoga). */
export function roundVars(spec: GameFlowSpec): FlowVariableDef[] {
  return spec.variables.filter((v) => v.scope === "round");
}

// ---------- przygotowanie ----------

export interface SumRuleView {
  ruleId: string;
  label: string;
  hint?: string;
  target: number;
  rows: { playerId: string; name: string; sum: number; ok: boolean; cells: VarCell[] }[];
}

export function sumRules(spec: GameFlowSpec, s: FlowState, players: Player[]): SumRuleView[] {
  const problems = setupProblems(spec, s);
  return spec.setup
    .filter((r) => r.kind === "sum_budget" && r.variable_ids?.length && typeof r.target_sum === "number")
    .map((r) => ({
      ruleId: r.id,
      label: r.label,
      hint: r.hint,
      target: r.target_sum!,
      rows: s.player_ids.map((pid) => {
        const cells = r.variable_ids!.map((id) => spec.variables.find((v) => v.id === id)).filter((v): v is FlowVariableDef => !!v).map((v) => varCell(v, s, pid));
        const p = problems.find((x) => x.ruleId === r.id && x.playerId === pid);
        return { playerId: pid, name: nameOf(players, pid), sum: p ? p.sum : r.target_sum!, ok: !p, cells };
      }),
    }));
}

/** Kliknięcie imienia w „Kto zaczyna?”. Jeden gracz: start bez wyboru. */
export function startEvent(s: FlowState, firstPlayerId?: string): FlowEvent {
  return s.player_ids.length > 1 && firstPlayerId ? { type: "COMPLETE_SETUP", firstPlayerId } : { type: "COMPLETE_SETUP" };
}

export function randomPlayer(ids: string[], rnd: () => number = Math.random): string {
  return ids[Math.min(ids.length - 1, Math.floor(rnd() * ids.length))];
}

// ---------- koniec rundy ----------

export interface EndRoundPlan {
  /** Zapytać, czy to koniec gry (gry bez stałej liczby rund). */
  askLast: boolean;
  question: string;
  /** Po odpowiedzi „następna runda”: wybór gracza, który ją zaczyna (manual_pick). */
  pickFirst: boolean;
  /** Ta runda na pewno jest ostatnia (stała liczba rund). */
  lastByCount: boolean;
}

export function endRoundPlan(spec: GameFlowSpec, s: FlowState): EndRoundPlan {
  const R = spec.rounds;
  const lastByCount = typeof R.count === "number" && s.round >= R.count;
  return {
    askLast: typeof R.count !== "number",
    question: R.end_game_question || DEFAULT_END_GAME_QUESTION,
    pickFirst: !lastByCount && R.first_player_rule === "manual_pick" && s.player_ids.length > 1,
    lastByCount,
  };
}

export function endRoundEvent(last: boolean, nextFirstPlayerId?: string): FlowEvent {
  if (last) return { type: "END_ROUND", last: true };
  return nextFirstPlayerId ? { type: "END_ROUND", nextFirstPlayerId } : { type: "END_ROUND" };
}

/** Rundę ręcznego trybu zamyka gracz; przy budżecie akcji runda kończy się sama (faza round_end). */
export function canCloseRoundManually(spec: GameFlowSpec, s: FlowState): boolean {
  return s.phase === "playing" && spec.rounds.mode === "manual_end";
}

/** „Koniec tury”: przy kilku akcjach w turze (pas) albo turach jednoczesnych („Następna tura”). */
export function endTurnLabel(spec: GameFlowSpec, s: FlowState): string | null {
  if (s.phase !== "playing") return null;
  if (spec.rounds.turn_order === "simultaneous") return "Następna tura (wszyscy)";
  if ((spec.rounds.actions_per_turn ?? 1) > 1) return "Koniec tury";
  return null;
}

// ---------- nawigacja ----------

/** Wznowienie partii: ekran Asystenta, dopóki gra trwa; potem arkusz punktacji. */
export function resumeHref(rec: M.MatchRecord): string {
  const flow = M.flowStateOf(rec);
  return flow && flow.state.phase !== "finished" ? `#/assist/${rec.match_id}` : `#/play/${rec.match_id}`;
}
