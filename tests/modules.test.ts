import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateMatch } from "../src/engine/index.ts";
import { manifestOf, row, rowPoints, stateOf } from "./helpers.ts";

describe("direct_sum", () => {
  it("sumuje pojedynczą liczbę i listę", () => {
    const r = row("r", "direct_sum", { input_mode: "additive_list" });
    assert.deepEqual(rowPoints(r, { a: 42, b: [4, 7, 2, 5] }), { a: 42, b: 18 });
  });
  it("sign: -1 odejmuje wpisane liczby dodatnie", () => {
    const r = row("r", "direct_sum", { sign: -1 });
    assert.deepEqual(rowPoints(r, { a: [6, 8] }), { a: -14 });
  });
  it("ignoruje wpisy ujemne bez allow_negative i przyjmuje z allow_negative", () => {
    assert.deepEqual(rowPoints(row("r", "direct_sum", {}), { a: [5, -2] }), { a: 5 });
    assert.deepEqual(rowPoints(row("r", "direct_sum", { allow_negative: true }), { a: [5, -2] }), { a: 3 });
  });
  it("brak wpisu daje 0, a śmieci nie psują wyniku", () => {
    assert.deepEqual(rowPoints(row("r", "direct_sum", {}), { a: undefined, b: "abc", c: NaN }), { a: 0, b: 0, c: 0 });
  });
});

describe("ratio_multiplier", () => {
  it("floor(ilość / per) * points", () => {
    assert.deepEqual(rowPoints(row("r", "ratio_multiplier", { per: 3, points: 1 }), { a: 7, b: 8, c: 2 }), { a: 2, b: 2, c: 0 });
  });
  it("ceil i round", () => {
    assert.deepEqual(rowPoints(row("r", "ratio_multiplier", { per: 3, points: 1, rounding: "ceil" }), { a: 7 }), { a: 3 });
    assert.deepEqual(rowPoints(row("r", "ratio_multiplier", { per: 2, points: 1, rounding: "round" }), { a: 3 }), { a: 2 });
  });
  it("mnożnik ujemny i sufit max_points", () => {
    assert.deepEqual(rowPoints(row("r", "ratio_multiplier", { per: 1, points: -2 }), { a: 3 }), { a: -6 });
    assert.deepEqual(rowPoints(row("r", "ratio_multiplier", { per: 1, points: 2, max_points: 10 }), { a: 8 }), { a: 10 });
  });
  it("per <= 0 nie dzieli przez zero", () => {
    assert.deepEqual(rowPoints(row("r", "ratio_multiplier", { per: 0, points: 1 }), { a: 5 }), { a: 5 });
  });
});

describe("tiered_table", () => {
  const table = { "1": 1, "2": 2, "3": 4, "4": 7, "5": 10, "6": 15 };
  it("single_lookup: próg i wartość 0", () => {
    const r = row("r", "tiered_table", { mode: "single_lookup", table: { "0": -1, "1": 0, "4": 2 } });
    assert.deepEqual(rowPoints(r, { a: 0, b: 3, c: 4, d: 9 }), { a: -1, b: 0, c: 2, d: 2 });
  });
  it("multi_instance: dwie trasy po 4 i trzy po 2", () => {
    const r = row("r", "tiered_table", { mode: "multi_instance", table });
    assert.deepEqual(rowPoints(r, { a: [4, 4, 2, 2, 2] }), { a: 20 });
  });
  it("overflow cap vs linear_extra", () => {
    const cap = row("r", "tiered_table", { mode: "single_lookup", table, overflow_rule: "cap" });
    const lin = row("r", "tiered_table", { mode: "single_lookup", table, overflow_rule: "linear_extra", overflow_points: 5 });
    assert.deepEqual(rowPoints(cap, { a: 8 }), { a: 15 });
    assert.deepEqual(rowPoints(lin, { a: 8 }), { a: 25 });
  });
});

describe("set_collection", () => {
  const science = row("s", "set_collection", {
    symbols: ["T", "C", "K"],
    squared_each: true,
    distinct_set_bonus: 7,
    wildcards: true,
  });
  it("7 Cudów: a² + b² + c² + 7·min", () => {
    // 2,1,1: 4+1+1 + 7*1 = 13
    assert.deepEqual(rowPoints(science, { a: { T: 2, C: 1, K: 1 } }), { a: 13 });
  });
  it("joker trafia tam, gdzie daje najwięcej punktów", () => {
    // 2,1,1 + joker: najlepiej 3,1,1 = 9+1+1+7 = 18
    assert.deepEqual(rowPoints(science, { a: { T: 2, C: 1, K: 1, _wild: 1 } }), { a: 18 });
    // 2,2,1 + joker: 3,2,1 -> 9+4+1+7 = 21 vs 2,2,2 -> 12+14 = 26
    assert.deepEqual(rowPoints(science, { a: { T: 2, C: 2, K: 1, _wild: 1 } }), { a: 26 });
  });
  it("wiele jokerów jest rozdzielanych optymalnie", () => {
    // 0,0,0 + 3 jokery: 1,1,1 -> 3+7=10 vs 3,0,0 -> 9
    assert.deepEqual(rowPoints(science, { a: { _wild: 3 } }), { a: 10 });
  });
  it("jokery są ignorowane bez wildcards", () => {
    const r = row("s", "set_collection", { symbols: ["T", "C"], squared_each: true });
    assert.deepEqual(rowPoints(r, { a: { T: 2, C: 1, _wild: 5 } }), { a: 5 });
  });
  it("unique_count_table liczy rodzaje o wartości > 0", () => {
    const r = row("s", "set_collection", { symbols: ["a", "b", "c"], unique_count_table: { "1": 1, "2": 3, "3": 6 } });
    assert.deepEqual(rowPoints(r, { x: { a: 5, b: 0, c: 2 } }), { x: 3 });
  });
});

describe("majority_ranking", () => {
  const mk = (p: Record<string, unknown>) => row("m", "majority_ranking", { rewards: [5, 2, 0], min_threshold: 1, ...p });
  it("1. i 2. miejsce bez remisów", () => {
    assert.deepEqual(rowPoints(mk({ tie_rule: "split_floor" }), { a: 6, b: 4, c: 1 }), { a: 5, b: 2, c: 0 });
  });
  it("remis 3-osobowy o 1. miejsce: floor((5+2+0)/3) = 2 (Oceania)", () => {
    assert.deepEqual(rowPoints(mk({ tie_rule: "split_floor" }), { a: 3, b: 3, c: 3 }), { a: 2, b: 2, c: 2 });
  });
  it("remis o 1. miejsce dwóch graczy zajmuje też 2. miejsce", () => {
    assert.deepEqual(rowPoints(mk({ tie_rule: "split_floor" }), { a: 5, b: 5, c: 3 }), { a: 3, b: 3, c: 0 });
  });
  it("split_ceil zaokrągla w górę", () => {
    assert.deepEqual(rowPoints(mk({ tie_rule: "split_ceil" }), { a: 5, b: 5, c: 3 }), { a: 4, b: 4, c: 0 });
  });
  it("full_each_skip_next i full_each_keep_next", () => {
    const rw = { rewards: [5, 2, 1] };
    assert.deepEqual(rowPoints(mk({ ...rw, tie_rule: "full_each_skip_next" }), { a: 5, b: 5, c: 3 }), { a: 5, b: 5, c: 1 });
    assert.deepEqual(rowPoints(mk({ ...rw, tie_rule: "full_each_keep_next" }), { a: 5, b: 5, c: 3 }), { a: 5, b: 5, c: 2 });
  });
  it("tie_rule none nie daje nagrody za remis", () => {
    assert.deepEqual(rowPoints(mk({ tie_rule: "none" }), { a: 5, b: 5, c: 3 }), { a: 0, b: 0, c: 0 });
  });
  it("min_threshold wyklucza zerowe wpisy", () => {
    assert.deepEqual(rowPoints(mk({}), { a: 0, b: 0, c: 2 }), { a: 0, b: 0, c: 5 });
  });
  it("base_multiplier dodaje punkty za samą wartość (Kaskadia)", () => {
    const r = mk({ base_multiplier: 1, rewards: undefined, rewards_by_players: { "2": [2], "3+": [3, 2, 1] } });
    assert.deepEqual(rowPoints(r, { a: 7, b: 4 }), { a: 9, b: 4 });
    assert.deepEqual(rowPoints(r, { a: 7, b: 4, c: 3 }), { a: 10, b: 6, c: 4 });
  });
  it("rewards_by_players: remis przy 2 graczach daje po 1 (split_floor z [2])", () => {
    const r = mk({ rewards: undefined, rewards_by_players: { "2": [2], "3+": [3, 2, 1] } });
    assert.deepEqual(rowPoints(r, { a: 4, b: 4 }), { a: 1, b: 1 });
  });
});

describe("boolean_bonus", () => {
  it("przyznaje punkty tylko przy true", () => {
    const r = row("b", "boolean_bonus", { points: 10, exclusive: false });
    assert.deepEqual(rowPoints(r, { a: true, b: false, c: undefined, d: true }), { a: 10, b: 0, c: 0, d: 10 });
  });
  it("exclusive: ostrzega, gdy zaznaczyło kilku graczy", () => {
    const r = row("b", "boolean_bonus", { points: 10, exclusive: true });
    const res = calculateMatch(stateOf({ a: { b: true }, b: { b: true } }), manifestOf([r]));
    assert.equal(res.warnings.length, 1);
  });
});

describe("penalty_and_caps i ograniczenia", () => {
  it("penalty_and_caps domyślnie odejmuje", () => {
    assert.deepEqual(rowPoints(row("p", "penalty_and_caps", { per: 1 }), { a: 3 }), { a: -3 });
  });
  it("caps wiersza i global_min_score", () => {
    const r = row("r", "direct_sum", { allow_negative: true }, { caps: { min_points: -5, max_points: 10 } });
    assert.deepEqual(rowPoints(r, { a: -9, b: 20, c: 4 }), { a: -5, b: 10, c: 4 });
    const res = calculateMatch(stateOf({ a: { r: -9 } }), manifestOf([row("r", "direct_sum", { allow_negative: true })], { gmin: 0 }));
    assert.equal(res.totals.a, 0);
  });
  it("korekty ręczne wchodzą do sumy", () => {
    const res = calculateMatch(
      stateOf({ a: { r: 10 } }, { manual: { a: [{ points: 3, note: "karta" }, { points: -1 }] } }),
      manifestOf([row("r", "direct_sum", {})]),
    );
    assert.equal(res.totals.a, 12);
    assert.equal(res.breakdown.a.manual_bonus, 2);
  });
});

describe("round_tracker", () => {
  const azulParams = {
    rounds: "dynamic",
    sub_module: "direct_sum",
    sub_params: { input_mode: "single" },
    penalty_module: "tiered_table",
    penalty_params: { mode: "single_lookup", table: { "1": -1, "2": -2, "3": -4, "4": -6, "5": -8, "6": -11, "7": -14 } },
    clamp_min_per_round: 0,
  };
  const rounds = [
    { main: 5, penalty: 2 }, // 5 - 2 = 3
    { main: 1, penalty: 4 }, // 1 - 6 = -5
    { main: 4, penalty: 0 }, // 4
  ];
  it("clamp_min_per_round zeruje ujemną rundę", () => {
    const r = row("rt", "round_tracker", azulParams);
    const res = calculateMatch(stateOf({ a: { rt: rounds } }), manifestOf([r]));
    assert.deepEqual(res.round_details.a.rt, [3, 0, 4]);
    assert.equal(res.totals.a, 7);
  });
  it("clamp_mode cumulative: tor nie schodzi poniżej 0", () => {
    const r = row("rt", "round_tracker", { ...azulParams, clamp_mode: "cumulative" });
    const res = calculateMatch(stateOf({ a: { rt: rounds } }), manifestOf([r]));
    // 3, potem -5 ale tor zatrzymuje się na 0 (-3), potem 4
    assert.deepEqual(res.round_details.a.rt, [3, -3, 4]);
    assert.equal(res.totals.a, 4);
  });
  it("rounds: dynamic obsługuje różną liczbę rund u graczy", () => {
    const r = row("rt", "round_tracker", { rounds: "dynamic", sub_module: "direct_sum" });
    const res = calculateMatch(stateOf({ a: { rt: [1, 2, 3, 4] }, b: { rt: [5] } }), manifestOf([r]));
    assert.deepEqual([res.totals.a, res.totals.b], [10, 5]);
  });
  it("stała liczba rund ignoruje nadmiarowe wpisy", () => {
    const r = row("rt", "round_tracker", { rounds: 2, sub_module: "direct_sum" });
    const res = calculateMatch(stateOf({ a: { rt: [1, 2, 99] } }), manifestOf([r]));
    assert.equal(res.totals.a, 3);
  });
  it("podmoduł majority_ranking porównuje graczy w każdej rundzie", () => {
    const r = row("rt", "round_tracker", {
      rounds: 2,
      sub_module: "majority_ranking",
      sub_params: { rewards: [4, 1], min_threshold: 1, tie_rule: "split_floor" },
    });
    const res = calculateMatch(stateOf({ a: { rt: [3, 1] }, b: { rt: [2, 5] } }), manifestOf([r]));
    // R1: a=4,b=1; R2: b=4,a=1
    assert.deepEqual([res.totals.a, res.totals.b], [5, 5]);
  });
});

describe("applies_to (gracze automa)", () => {
  it("wiersz dla humans nie liczy się automie", () => {
    const r = row("h", "direct_sum", {}, { applies_to: ["human"] });
    const res = calculateMatch(
      stateOf({ a: { h: 5 }, bot: { h: 9 } }, { roles: { a: "human", bot: "automa" } }),
      manifestOf([r]),
    );
    assert.deepEqual([res.totals.a, res.totals.bot], [5, 0]);
  });
});
