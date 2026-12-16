import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/app/match.ts";
import { summarize, playersLabel } from "../src/app/format.ts";
import { parseRoute } from "../src/app/main.ts";
import * as T from "../src/games/templates.ts";

const players = (...names: string[]) => names.map((name, i) => ({ id: `p${i}`, name }));
const sandPatches = M.patchesFor("my-first-sandcastles", T.STARTER_PATCHES);

describe("wybór nakładek", () => {
  it("domyślnie zaznacza pierwszy wariant z każdej grupy wykluczającej", () => {
    assert.deepEqual(M.defaultPatchSelection(sandPatches), ["sandcastles-variant-basic"]);
    assert.deepEqual(M.defaultPatchSelection(M.patchesFor("wingspan-base", T.STARTER_PATCHES)), []);
  });
  it("radio: wybór wariantu zastępuje drugi z tej samej grupy, dodatki się przełączają", () => {
    let sel = M.defaultPatchSelection(sandPatches);
    sel = M.togglePatch(sel, T.sandcastlesAdvanced, sandPatches);
    assert.deepEqual(sel, ["sandcastles-variant-advanced"]);
    sel = M.togglePatch(sel, T.sandcastlesAdvanced, sandPatches);
    assert.deepEqual(sel, ["sandcastles-variant-advanced"], "kliknięcie wybranego radia nie odznacza go");
    sel = M.togglePatch(sel, T.sandcastlesSkills, sandPatches);
    assert.deepEqual(sel.sort(), ["sandcastles-exp-skills", "sandcastles-variant-advanced"]);
    sel = M.togglePatch(sel, T.sandcastlesSkills, sandPatches);
    assert.deepEqual(sel, ["sandcastles-variant-advanced"]);
  });
});

describe("tworzenie partii", () => {
  it("zapisuje migawkę złożonego manifestu i puste wpisy", () => {
    const m = M.createMatch(T.wingspanBase, ["wingspan-exp-oceania"], M.patchesFor("wingspan-base", T.STARTER_PATCHES), players("Ala ", "Bob"));
    assert.equal(m.status, "active");
    assert.ok(m.manifest_snapshot.rows.some((r) => r.id === "nectar_forest"));
    assert.deepEqual(m.patch_titles, ["Dodatek: Oceania"]);
    assert.equal(m.players[0].name, "Ala");
    assert.deepEqual(m.inputs, { p0: {}, p1: {} });
  });
  it("waliduje graczy: puste, zdublowane imiona i limity z nakładek", () => {
    assert.throws(() => M.createMatch(T.azul, [], [], players("A", "")), /imię/);
    assert.throws(() => M.createMatch(T.azul, [], [], players("Ala", "ala")), /różne/);
    assert.throws(() => M.createMatch(T.azul, [], [], players("A")), /od 2 do 4/);
    const ck = M.patchesFor("critter-kitchen", T.STARTER_PATCHES);
    const seven = players("A", "B", "C", "D", "E", "F", "G");
    assert.throws(() => M.createMatch(T.critterKitchen, [], ck, seven), /od 1 do 5/);
    assert.equal(M.createMatch(T.critterKitchen, ["critter-kitchen-exp-food-trucks"], ck, seven).players.length, 7);
    const cs = M.patchesFor("cascadia", T.STARTER_PATCHES);
    assert.throws(() => M.createMatch(T.cascadia, ["cascadia-solo"], cs, players("A", "B")), /wymaga 1 graczy/);
  });
  it("migawka nie zmienia się po późniejszej edycji szablonu", () => {
    const tpl = structuredClone(T.sevenWonders);
    const m = M.createMatch(tpl, [], [], players("A", "B"));
    tpl.rows[1].params.per = 1;
    const withCoins = M.setInput(m, "p0", "coins", 9);
    assert.equal(M.calculate(withCoins).breakdown.p0.coins, 3);
  });
});

describe("zmiany wpisów", () => {
  const base = () => M.createMatch(T.ticketToRide, [], [], players("A", "B"));
  it("nie mutują poprzedniego stanu", () => {
    const a = base();
    const b = M.pushToList(a, "p0", "routes", 4);
    assert.deepEqual(a.inputs.p0, {});
    assert.deepEqual(b.inputs.p0.routes, [4]);
  });
  it("lista: dodawanie, usuwanie z środka, cofanie ostatniego", () => {
    let m = base();
    for (const n of [6, 4, 2]) m = M.pushToList(m, "p0", "routes", n);
    m = M.removeFromList(m, "p0", "routes", 1);
    assert.deepEqual(M.getInput(m, "p0", "routes"), [6, 2]);
    m = M.undoLast(m, "p0", "routes");
    assert.deepEqual(M.getInput(m, "p0", "routes"), [6]);
    assert.equal(M.calculate(m).totals.p0, 15);
  });
  it("setInput(undefined) usuwa wpis", () => {
    const m = M.setInput(M.setInput(base(), "p0", "longest_route", true), "p0", "longest_route", undefined);
    assert.equal("longest_route" in m.inputs.p0, false);
  });
  it("zakończonej partii nie można edytować", () => {
    const done = M.finishMatch(base());
    assert.equal(done.status, "finished");
    assert.ok(done.finished_at);
    assert.throws(() => M.setInput(done, "p0", "routes", [1]), /Zakończonej/);
  });
  it("korekty ręczne z notatką", () => {
    let m = M.addManualBonus(base(), "p1", 5, "  karta  ");
    m = M.addManualBonus(m, "p1", -2, "");
    assert.deepEqual(m.manual_bonuses?.p1, [{ points: 5, note: "karta" }, { points: -2 }]);
    m = M.removeManualBonus(m, "p1", 0);
    assert.equal(M.calculate(m).totals.p1, -2);
  });
});

describe("rundy", () => {
  it("Azul: wpis muru i podłogi w dowolnej rundzie, liczba rund rośnie dynamicznie", () => {
    let m = M.createMatch(T.azul, [], [], players("A", "B"));
    const row = m.manifest_snapshot.rows[0];
    assert.equal(M.roundCount(m, row), 1);
    m = M.setRoundEntry(m, "p0", row, 0, "main", 5);
    m = M.setRoundEntry(m, "p0", row, 0, "penalty", 2);
    m = M.setRoundEntry(m, "p0", row, 2, "main", 4);
    assert.deepEqual(M.getInput(m, "p0", "rounds"), [{ main: 5, penalty: 2 }, {}, { main: 4 }]);
    assert.equal(M.roundCount(m, row), 3);
    assert.equal(M.getRoundPart(m, "p0", row, 0, "penalty"), 2);
    assert.deepEqual(M.calculate(m).round_details.p0.rounds, [3, 0, 4]);
  });
  it("Na Skrzydłach: 4 stałe rundy z etykietami; Zwierzęce Rewolucje: własne etykiety", () => {
    const m = M.createMatch(T.wingspanBase, [], [], players("A", "B"));
    const row = m.manifest_snapshot.rows.find((r) => r.id === "round_goals")!;
    assert.equal(M.roundCount(m, row), 4);
    assert.equal(M.roundLabel(row, 3), "Runda 4");
    const m2 = M.setRoundEntry(m, "p1", row, 1, null, 3);
    assert.deepEqual(M.getInput(m2, "p1", "round_goals"), [undefined, 3]);
    assert.equal(M.calculate(m2).totals.p1, 3);
    const ck = T.critterKitchen.rows[0];
    assert.equal(M.roundLabel(ck, 1), "Wyzwania II");
  });
});

describe("remisy i solo w aplikacji", () => {
  it("wpis kryterium remisu rozstrzyga partię", () => {
    let m = M.createMatch(T.wingspanBase, [], [], players("A", "B"));
    m = M.setInput(M.setInput(m, "p0", "eggs", 5), "p1", "eggs", 5);
    assert.equal(M.calculate(m).needs_tie_breaker, true);
    m = M.setTieBreakerInput(M.setTieBreakerInput(m, "unused_food", "p0", 1), "unused_food", "p1", 4);
    const r = M.calculate(m);
    assert.equal(r.needs_tie_breaker, false);
    assert.equal(r.ranking[0].player_id, "p1");
  });
  it("rekord osobisty solo z historii tej samej konfiguracji", () => {
    const cs = M.patchesFor("cascadia", T.STARTER_PATCHES);
    const play = (bear: number) => M.finishMatch(M.setInput(M.createMatch(T.cascadia, ["cascadia-solo"], cs, players("Ja")), "p0", "bear", bear));
    const history = [play(70), play(95), M.finishMatch(M.setInput(M.createMatch(T.cascadia, [], cs, players("A", "B")), "p0", "bear", 300))];
    const now = M.setInput(M.createMatch(T.cascadia, ["cascadia-solo"], cs, players("Ja")), "p0", "bear", 101);
    assert.equal(M.soloPersonalBest(now, history), 95);
    const r = M.calculateWithHistory(now, history);
    assert.equal(r.solo?.beat_personal_best, true);
    assert.equal(r.solo?.achieved?.min_score, 100);
    assert.equal(now.solo_personal_best, undefined, "rekord nie jest zapisywany w stanie partii");
  });
});

describe("formatowanie i routing", () => {
  it("summarize dla każdego modułu", () => {
    const [routes, done, failed, longest] = T.ticketToRide.rows;
    assert.equal(summarize(routes, [4, 4, 6, 2]), "6, 4×2, 2");
    assert.equal(summarize(done, [4, 7]), "(4 + 7)");
    assert.equal(summarize(failed, [6]), "−6");
    assert.equal(summarize(longest, true), "✓ Tak");
    assert.equal(summarize(T.sevenWonders.rows[6], { Tabliczka: 2, Cyrkiel: 1, _wild: 1 }), "2/1/0 +1J");
    assert.equal(summarize(T.azul.rows[0], [{ main: 5, penalty: 2 }, { main: 4 }]), "5/−2 · 4");
    assert.equal(summarize(T.sandcastles.rows[0], [1, 2, 3]), "+1 +2 +3");
    assert.equal(summarize(T.sandcastles.rows[0], [3, 1, 2, 3]), "… +1 +2 +3");
    assert.equal(summarize(T.azul.rows[1], undefined), "—");
  });
  it("playersLabel", () => {
    assert.equal(playersLabel(1, 1), "1 gracz");
    assert.equal(playersLabel(2, 4), "2–4 graczy");
  });
  it("parseRoute", () => {
    assert.deepEqual(parseRoute(""), { name: "home" });
    assert.deepEqual(parseRoute("#/new/7-wonders"), { name: "setup", gameId: "7-wonders" });
    assert.deepEqual(parseRoute("#/play/match_1"), { name: "play", matchId: "match_1" });
    assert.deepEqual(parseRoute("#/results/match_1"), { name: "results", matchId: "match_1" });
    assert.deepEqual(parseRoute("#/nieznane"), { name: "home" });
  });
});

import { exportableSettings, SECRET_SETTINGS_KEYS } from "../src/app/db.ts";

describe("Etap 3: routing i eksport", () => {
  it("parseRoute dla ekranów AI i biblioteki", () => {
    assert.deepEqual(parseRoute("#/ai/new"), { name: "import", baseId: null });
    assert.deepEqual(parseRoute("#/ai/patch/wingspan-base"), { name: "import", baseId: "wingspan-base" });
    assert.deepEqual(parseRoute("#/review"), { name: "review" });
    assert.deepEqual(parseRoute("#/game/azul"), { name: "manage", gameId: "azul" });
    assert.deepEqual(parseRoute("#/edit/game/azul"), { name: "edit", kind: "game", id: "azul" });
    assert.deepEqual(parseRoute("#/edit/patch/cascadia-solo"), { name: "edit", kind: "patch", id: "cascadia-solo" });
    assert.deepEqual(parseRoute("#/edit/inne/x"), { name: "home" });
  });
  it("klucz API i szkic nigdy nie trafiają do eksportu ustawień", () => {
    const records = [
      { key: "app", value: { theme: "dark" } },
      { key: "ai", value: { gemini_api_key: "AIzaSEKRET", gemini_model: "x" } },
      { key: "draft", value: {} },
    ];
    const out = exportableSettings(records);
    assert.deepEqual(out.map((r) => r.key), ["app"]);
    assert.equal(JSON.stringify(out).includes("AIza"), false);
    assert.deepEqual([...SECRET_SETTINGS_KEYS], ["ai", "draft"]);
  });
});
