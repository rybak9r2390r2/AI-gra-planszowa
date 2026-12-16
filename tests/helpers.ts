import { calculateMatch } from "../src/engine/index.ts";
import type { GameManifest, ManualBonusEntry, MatchState, Row, TieBreaker } from "../src/engine/index.ts";

export function manifestOf(
  rows: Row[],
  opts: { tie_breakers?: TieBreaker[]; win?: "highest" | "lowest"; min?: number; max?: number; gmin?: number } = {},
): GameManifest {
  return {
    meta: { schema_version: "1.0", game_id: "test", title: "Test", players: { min: 1, max: 7 } },
    rules: {
      win_condition: opts.win ?? "highest",
      ...(opts.gmin !== undefined ? { global_min_score: opts.gmin } : {}),
      tie_breakers: opts.tie_breakers ?? [],
    },
    rows,
    manual_bonus: { enabled: true, label: "Korekty" },
  };
}

export function stateOf(
  inputs: Record<string, Record<string, unknown>>,
  extra: {
    manual?: Record<string, ManualBonusEntry[]>;
    tb?: Record<string, Record<string, number>>;
    roles?: Record<string, "human" | "automa">;
  } = {},
): MatchState {
  return {
    match_id: "m1",
    date: "2026-12-16",
    players: Object.keys(inputs).map((id) => ({ id, name: id, role: extra.roles?.[id] })),
    active_patch_ids: [],
    inputs,
    manual_bonuses: extra.manual,
    tie_breaker_inputs: extra.tb,
  };
}

/** Punkty jednego wiersza dla wszystkich graczy: { gracz: punkty }. */
export function rowPoints(row: Row, values: Record<string, unknown>): Record<string, number> {
  const inputs: Record<string, Record<string, unknown>> = {};
  for (const [pid, v] of Object.entries(values)) inputs[pid] = { [row.id]: v };
  const res = calculateMatch(stateOf(inputs), manifestOf([row]));
  return Object.fromEntries(Object.keys(values).map((pid) => [pid, res.breakdown[pid][row.id]]));
}

export const row = (id: string, module: Row["module"], params: Row["params"], extra: Partial<Row> = {}): Row => ({
  id,
  label: id,
  module,
  params,
  ...extra,
});
