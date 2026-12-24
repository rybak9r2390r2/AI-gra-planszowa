// Ręczna poprawka w arkuszu nie znika po powrocie z Asystenta.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/app/match.ts";
import * as T from "../src/games/templates.ts";
import type { FlowEvent } from "../src/engine/index.ts";

const ev = (rec: M.MatchRecord, event: FlowEvent) => {
  const d = M.flowDispatch(rec, event);
  assert.ok(d.result.ok, JSON.stringify(d.result));
  return d.rec;
};
/** Partia Na Skrzydłach po wyborze startowym. */
const start = () => {
  let r = M.createMatch(T.wingspanBase, [], [], [{ id: "a", name: "Ania", role: "human" }, { id: "b", name: "Bartek", role: "human" }], new Date(), { assistant: true });
  for (const playerId of ["a", "b"]) r = ev(r, { type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId });
  return ev(r, { type: "COMPLETE_SETUP", firstPlayerId: "a" });
};
const eggs = (rec: M.MatchRecord, delta: number) => ev(rec, { type: "ADJUST_VAR", varId: "jaja", delta, playerId: "a" });
const cell = (rec: M.MatchRecord) => M.getInput(rec, "a", "eggs");

describe("Asystent → arkusz: ręczne poprawki", () => {
  const five = () => M.applyFlowToScoreSheet(eggs(start(), 5));

  it("5 z Asystenta → ręczne 7 → ponowne przejście: zostaje 7, także kolejny raz", () => {
    let r = M.setInput(five(), "a", "eggs", 7);
    assert.deepEqual(M.flowConflicts(r), []);
    for (let i = 0; i < 3; i++) r = M.applyFlowToScoreSheet(r);
    assert.equal(cell(r), 7);
  });

  it("bez poprawki arkusz dalej nadąża za Asystentem", () => {
    const r = eggs(five(), 1);
    assert.deepEqual(M.flowConflicts(r), []);
    assert.equal(cell(M.applyFlowToScoreSheet(r)), 6);
  });

  it("zmieniły się obie wartości: konflikt, wybór gracza, bez pytania po raz drugi", () => {
    const r = eggs(M.setInput(five(), "a", "eggs", 7), 1);
    const [c, ...rest] = M.flowConflicts(r);
    assert.equal(rest.length, 0);
    assert.equal(M.conflictLabel(r, c), "Ania, Jaja: w arkuszu 7, w Asystencie 6");
    const kept = M.applyFlowToScoreSheet(r, undefined, "manual");
    assert.equal(cell(kept), 7);
    assert.deepEqual(M.flowConflicts(kept), []);
    assert.equal(cell(M.applyFlowToScoreSheet(kept)), 7);
    assert.equal(cell(M.applyFlowToScoreSheet(r, undefined, "assistant")), 6);
  });

  it("poprawka na zero i skasowany wpis też zostają", () => {
    assert.equal(cell(M.applyFlowToScoreSheet(M.setInput(five(), "a", "eggs", 0))), 0);
    assert.equal(cell(M.applyFlowToScoreSheet(M.setInput(five(), "a", "eggs", undefined))), undefined);
  });

  it("wpis zrobiony przed pierwszym przejściem: zero z Asystenta go nie kasuje, inna wartość pyta", () => {
    const base = M.setInput(start(), "a", "eggs", 4);
    assert.equal(cell(M.applyFlowToScoreSheet(base)), 4);
    assert.equal(M.flowConflicts(eggs(base, 5)).length, 1);
  });

  it("wiersz rundowy: poprawka 1. rundy zostaje, a 2. runda dochodzi bez pytania", () => {
    const varId = "cel_rundy";
    const round = (r: M.MatchRecord, points: number) => {
      const s = M.flowStateOf(r)!.state;
      r = ev(r, { type: "ADJUST_VAR", varId, delta: points, playerId: "a" });
      for (const pid of s.player_ids) if (s.budgets[pid]) r = ev(r, { type: "ADJUST_BUDGET", delta: -s.budgets[pid], playerId: pid });
      return ev(r, { type: "END_ROUND" });
    };
    let r = M.applyFlowToScoreSheet(round(start(), 3));
    assert.deepEqual(M.getInput(r, "a", "round_goals"), [3]);
    r = round(M.setInput(r, "a", "round_goals", [5]), 2);
    assert.deepEqual(M.flowConflicts(r), []);
    assert.deepEqual(M.getInput(M.applyFlowToScoreSheet(r), "a", "round_goals"), [5, 2]);
  });
});
