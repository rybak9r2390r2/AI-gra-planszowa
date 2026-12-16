import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateMatch, composeManifest, sanitizeManifest } from "../src/engine/index.ts";
import type { RulePatch, TieBreaker } from "../src/engine/index.ts";
import { manifestOf, row, stateOf } from "./helpers.ts";

const pts = row("pts", "direct_sum", {});
const coins = row("coins", "ratio_multiplier", { per: 3, points: 1 });

describe("ranking i remisy", () => {
  it("sortuje malejąco i numeruje miejsca", () => {
    const res = calculateMatch(stateOf({ a: { pts: 5 }, b: { pts: 9 }, c: { pts: 7 } }), manifestOf([pts]));
    assert.deepEqual(res.ranking.map((r) => [r.player_id, r.place]), [["b", 1], ["c", 2], ["a", 3]]);
    assert.equal(res.needs_tie_breaker, false);
    assert.deepEqual(res.tied_player_ids, []);
  });
  it("win_condition lowest: wygrywa najniższy wynik", () => {
    const res = calculateMatch(stateOf({ a: { pts: 5 }, b: { pts: 9 } }), manifestOf([pts], { win: "lowest" }));
    assert.equal(res.ranking[0].player_id, "a");
  });
  it("remis bez kryteriów: wspólne miejsce, bez pytania", () => {
    const res = calculateMatch(stateOf({ a: { pts: 5 }, b: { pts: 5 }, c: { pts: 1 } }), manifestOf([pts]));
    assert.deepEqual(res.ranking.map((r) => r.place), [1, 1, 3]);
    assert.deepEqual(res.tied_player_ids.sort(), ["a", "b"]);
    assert.equal(res.needs_tie_breaker, false);
  });
  const manual: TieBreaker = { id: "food", label: "Żetony", direction: "highest" };
  it("remis z kryterium do wpisania: prosi o brakujące dane", () => {
    const res = calculateMatch(stateOf({ a: { pts: 5 }, b: { pts: 5 } }), manifestOf([pts], { tie_breakers: [manual] }));
    assert.equal(res.needs_tie_breaker, true);
    assert.deepEqual(res.missing_tie_breaker_ids, ["food"]);
  });
  it("po wpisaniu kryterium remis jest rozstrzygnięty", () => {
    const res = calculateMatch(
      stateOf({ a: { pts: 5 }, b: { pts: 5 } }, { tb: { food: { a: 1, b: 3 } } }),
      manifestOf([pts], { tie_breakers: [manual] }),
    );
    assert.equal(res.needs_tie_breaker, false);
    assert.deepEqual(res.ranking.map((r) => [r.player_id, r.place]), [["b", 1], ["a", 2]]);
  });
  it("kryterium direction lowest", () => {
    const res = calculateMatch(
      stateOf({ a: { pts: 5 }, b: { pts: 5 } }, { tb: { food: { a: 1, b: 3 } } }),
      manifestOf([pts], { tie_breakers: [{ ...manual, direction: "lowest" }] }),
    );
    assert.equal(res.ranking[0].player_id, "a");
  });
  it("source_row_id rozstrzyga automatycznie, bez pytania", () => {
    const tb: TieBreaker = { id: "c", label: "Punkty z monet", direction: "highest", source_row_id: "coins" };
    const res = calculateMatch(
      stateOf({ a: { pts: 4, coins: 3 }, b: { pts: 3, coins: 6 } }),
      manifestOf([pts, coins], { tie_breakers: [tb] }),
    );
    // a: 4+1 = 5, b: 3+2 = 5 -> remis, zwycięża b (2 > 1 pkt z monet)
    assert.equal(res.needs_tie_breaker, false);
    assert.equal(res.ranking[0].player_id, "b");
  });
  it("source_value input używa surowej liczby monet, nie punktów (floor(7/3) = floor(8/3))", () => {
    const tb: TieBreaker = { id: "c", label: "Monety", direction: "highest", source_row_id: "coins", source_value: "input" };
    const res = calculateMatch(
      stateOf({ a: { pts: 3, coins: 8 }, b: { pts: 3, coins: 7 } }),
      manifestOf([pts, coins], { tie_breakers: [tb] }),
    );
    assert.equal(res.ranking[0].player_id, "a");
    assert.equal(res.needs_tie_breaker, false);
  });
  it("source_value input_count liczy pozycje listy (ukończone bilety)", () => {
    const tb: TieBreaker = { id: "t", label: "Bilety", direction: "highest", source_row_id: "done", source_value: "input_count" };
    const done = row("done", "direct_sum", {});
    const res = calculateMatch(
      stateOf({ a: { done: [20], pts: 0 }, b: { done: [5, 5, 10], pts: 0 } }),
      manifestOf([done, pts], { tie_breakers: [tb] }),
    );
    assert.equal(res.ranking[0].player_id, "b");
  });
  it("łańcuch: drugie kryterium rozstrzyga, gdy pierwsze remisuje", () => {
    const tbs: TieBreaker[] = [
      { id: "one", label: "1", direction: "highest" },
      { id: "two", label: "2", direction: "highest" },
    ];
    const res = calculateMatch(
      stateOf({ a: { pts: 5 }, b: { pts: 5 } }, { tb: { one: { a: 2, b: 2 }, two: { a: 1, b: 4 } } }),
      manifestOf([pts], { tie_breakers: tbs }),
    );
    assert.equal(res.ranking[0].player_id, "b");
    assert.equal(res.needs_tie_breaker, false);
  });
  it("kryterium w pełni wpisane, a nadal remis: wspólne zwycięstwo bez pytania", () => {
    const res = calculateMatch(
      stateOf({ a: { pts: 5 }, b: { pts: 5 } }, { tb: { food: { a: 2, b: 2 } } }),
      manifestOf([pts], { tie_breakers: [manual] }),
    );
    assert.equal(res.needs_tie_breaker, false);
    assert.deepEqual(res.ranking.map((r) => r.place), [1, 1]);
  });
  it("remis poza podium nie wywołuje pytania", () => {
    const res = calculateMatch(
      stateOf({ a: { pts: 9 }, b: { pts: 2 }, c: { pts: 2 } }),
      manifestOf([pts], { tie_breakers: [manual] }),
    );
    assert.equal(res.needs_tie_breaker, false);
  });
});

describe("composeManifest", () => {
  const base = manifestOf([row("a", "direct_sum", {}), row("b", "direct_sum", {})]);
  const baseBefore = structuredClone(base);
  const patch = (p: Partial<RulePatch>): RulePatch => ({
    patch_id: "p",
    target_game_id: "test",
    type: "expansion",
    title: "P",
    priority: 20,
    exclusive_group: null,
    operations: {},
    ...p,
  });
  it("add_rows po wskazanym wierszu i na końcu", () => {
    const m = composeManifest(base, [
      patch({ operations: { add_rows: [{ after_row_id: "a", row: row("x", "direct_sum", {}) }, { after_row_id: null, row: row("y", "direct_sum", {}) }] } }),
    ]);
    assert.deepEqual(m.rows.map((r) => r.id), ["a", "x", "b", "y"]);
  });
  it("replace_row i remove_row", () => {
    const m = composeManifest(base, [
      patch({ operations: { replace_row: [{ row_id: "a", row: row("a", "ratio_multiplier", { per: 1, points: 2 }) }], remove_row: ["b"] } }),
    ]);
    assert.deepEqual(m.rows.map((r) => [r.id, r.module]), [["a", "ratio_multiplier"]]);
  });
  it("modify_meta podnosi limit graczy, modify_rules zmienia zasady", () => {
    const m = composeManifest(base, [
      patch({ operations: { modify_meta: { players: { max: 9 } }, modify_rules: { global_min_score: 0 } } }),
    ]);
    assert.equal(m.meta.players.max, 9);
    assert.equal(m.meta.players.min, 1);
    assert.equal(m.rules.global_min_score, 0);
  });
  it("kolejność wg priorytetu, a nie wg listy", () => {
    const m = composeManifest(base, [
      patch({ patch_id: "late", priority: 90, operations: { replace_row: [{ row_id: "a", row: { ...row("a", "direct_sum", {}), label: "późny" } }] } }),
      patch({ patch_id: "early", priority: 10, operations: { replace_row: [{ row_id: "a", row: { ...row("a", "direct_sum", {}), label: "wczesny" } }] } }),
    ]);
    assert.equal(m.rows[0].label, "późny");
  });
  it("exclusive_group: dwa warianty z jednej grupy to błąd", () => {
    assert.throws(
      () => composeManifest(base, [patch({ patch_id: "v1", exclusive_group: "g" }), patch({ patch_id: "v2", exclusive_group: "g" })]),
      /wykluczają/,
    );
  });
  it("błędy: zły target, brak wiersza, duplikat id", () => {
    assert.throws(() => composeManifest(base, [patch({ target_game_id: "inna" })]), /dotyczy gry/);
    assert.throws(() => composeManifest(base, [patch({ operations: { remove_row: ["zzz"] } })]), /brak wiersza/);
    assert.throws(() => composeManifest(base, [patch({ operations: { add_rows: [{ after_row_id: null, row: row("a", "direct_sum", {}) }] } })]), /już istnieje/);
  });
  it("pusty dodatek nic nie zmienia i nie mutuje bazy", () => {
    const m = composeManifest(base, [patch({ operations: {} })]);
    assert.deepEqual(m, base);
    assert.notEqual(m, base);
    assert.deepEqual(base, baseBefore);
  });
});

describe("sanitizeManifest", () => {
  const raw = (rows: unknown[], extra: Record<string, unknown> = {}) => ({
    meta: { game_id: "g", title: "G", players: { min: 2, max: 4 } },
    rules: { win_condition: "highest", tie_breakers: [] },
    rows,
    ...extra,
  });
  it("per <= 0 zamienia na 1", () => {
    const { manifest, warnings } = sanitizeManifest(raw([{ id: "r", label: "R", module: "ratio_multiplier", params: { per: 0, points: 1 } }]));
    assert.equal(manifest.rows[0].params.per, 1);
    assert.ok(warnings.some((w) => /per/.test(w)));
  });
  it("nieznany moduł -> direct_sum z ostrzeżeniem", () => {
    const { manifest, warnings } = sanitizeManifest(raw([{ id: "r", label: "R", module: "eval_js", params: { code: "x" } }]));
    assert.equal(manifest.rows[0].module, "direct_sum");
    assert.equal("code" in manifest.rows[0].params, false);
    assert.equal(warnings.length, 1);
  });
  it("unikalne id wierszy", () => {
    const { manifest } = sanitizeManifest(raw([{ id: "r", module: "direct_sum" }, { id: "r", module: "direct_sum" }]));
    assert.deepEqual(manifest.rows.map((r) => r.id), ["r", "r_2"]);
  });
  it("uzupełnia domyślne wartości i zawsze dodaje wentyl bezpieczeństwa", () => {
    const { manifest } = sanitizeManifest({ rows: [{ id: "m", module: "majority_ranking", params: { rewards: [3] } }] });
    assert.equal(manifest.manual_bonus.enabled, true);
    assert.equal(manifest.rules.win_condition, "highest");
    assert.equal(manifest.rows[0].params.tie_rule, "split_floor");
    assert.equal(manifest.rows[0].params.min_threshold, 1);
    assert.equal(manifest.rows[0].label, "m");
  });
  it("source_row_id wskazujący nieistniejący wiersz jest usuwany z ostrzeżeniem", () => {
    const { manifest, warnings } = sanitizeManifest(
      raw([{ id: "r", module: "direct_sum" }], { rules: { tie_breakers: [{ id: "t", source_row_id: "nie_ma" }] } }),
    );
    assert.equal(manifest.rules.tie_breakers[0].source_row_id, undefined);
    assert.equal(warnings.length, 1);
  });
  it("odwrócony zakres graczy jest naprawiany", () => {
    const { manifest } = sanitizeManifest(raw([], { meta: { players: { min: 5, max: 2 } } }));
    assert.deepEqual(manifest.meta.players, { min: 2, max: 5 });
  });
  it("round_tracker: zły sub_module i liczba rund", () => {
    const { manifest } = sanitizeManifest(raw([{ id: "rt", module: "round_tracker", params: { rounds: -1, sub_module: "round_tracker" } }]));
    assert.equal(manifest.rows[0].params.rounds, "dynamic");
    assert.equal(manifest.rows[0].params.sub_module, "direct_sum");
  });
  it("odrzuca wejście niebędące obiektem i nie mutuje wejścia", () => {
    assert.throws(() => sanitizeManifest(null));
    const input = raw([{ id: "r", module: "ratio_multiplier", params: { per: 0 } }]);
    const copy = structuredClone(input);
    sanitizeManifest(input);
    assert.deepEqual(input, copy);
  });
});
