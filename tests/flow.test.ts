import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  composeManifest,
  dispatchFlow,
  EMPTY_PERSISTED,
  END_GAME_QUESTION_MAX,
  exportFlowToScoreSheet,
  initFlow,
  replayFlow,
  sanitizeFlow,
  sanitizeFlowPatch,
  sanitizeManifest,
  setupProblems,
  validateFlow,
} from "../src/engine/index.ts";
import type { FlowEvent, FlowState, GameFlowSpec, GameManifest, PersistedFlowState } from "../src/engine/index.ts";
import * as M from "../src/app/match.ts";
import * as T from "../src/games/templates.ts";
import { azulFlow, wingspanFlow, wingspanOceaniaFlow } from "../src/games/flows.ts";
import { backupBundle, parseBundle } from "../src/share/bundle.ts";

const ALA = "p0";
const BOB = "p1";
const players = [{ id: ALA, name: "Ala" }, { id: BOB, name: "Bob" }];
const wingPatches = M.patchesFor("wingspan-base", T.STARTER_PATCHES);

/** Partia z Asystentem: wysyła zdarzenia i pilnuje, że każde zostało przyjęte (chyba że expectError). */
function session(game: GameManifest, patchIds: string[], available = M.patchesFor(game.meta.game_id, T.STARTER_PATCHES)) {
  let rec = M.createMatch(game, patchIds, available, players, new Date("2026-12-16T18:00:00Z"), { assistant: true });
  let state = M.flowStateOf(rec)!.state;
  const send = (e: FlowEvent) => {
    const r = M.flowDispatch(rec, e, state);
    assert.ok(r.result.ok, `${e.type} odrzucone: ${!r.result.ok ? r.result.error.message : ""}`);
    rec = r.rec;
    state = r.result.state;
    return state;
  };
  const fail = (e: FlowEvent, code: string) => {
    const r = M.flowDispatch(rec, e, state);
    assert.equal(r.result.ok, false, `${e.type} powinno zostać odrzucone`);
    if (!r.result.ok) assert.equal(r.result.error.code, code);
    assert.equal(r.rec, rec, "odrzucone zdarzenie nie zmienia partii");
    return r.result;
  };
  return { get rec() { return rec; }, get state() { return state; }, send, fail, set rec(v) { rec = v; state = M.flowStateOf(v)!.state; } };
}

const current = (s: FlowState) => s.player_ids[s.current_player_index];
/** Faza jako zwykły napis (TypeScript zawęża typ po wcześniejszych asercjach). */
const phaseOf = (s: FlowState): string => s.phase;

// ======================= Na Skrzydłach + Oceania =======================

describe("symulacja: Na Skrzydłach + Oceania (fixed_budget, sequential, rotacja 1. gracza)", () => {
  it("przygotowanie → 4 rundy → korekty → UNDO → eksport do arkusza → wynik", () => {
    const g = session(T.wingspanBase, ["wingspan-exp-oceania"]);
    const flow = g.rec.manifest_snapshot.flow!;
    assert.deepEqual(flow.variables.map((v) => v.id).slice(-3), ["nektar_las", "nektar_laka", "nektar_woda"]);
    assert.equal(g.state.phase, "setup");

    // --- przygotowanie: suma kart i pożywienia = 5 ---
    g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 3, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "jedzenie_start", delta: 2, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 4, playerId: BOB });
    const bad = g.fail({ type: "COMPLETE_SETUP" }, "setup_invalid");
    assert.match(!bad.ok ? bad.error.message : "", /suma 4 zamiast 5/);
    g.send({ type: "ADJUST_VAR", varId: "jedzenie_start", delta: 1, playerId: BOB });
    g.send({ type: "COMPLETE_SETUP" });
    assert.deepEqual([g.state.phase, g.state.round, current(g.state), g.state.budgets], ["playing", 1, ALA, { p0: 8, p1: 8 }]);

    // --- runda 1: Ala zaczyna od ptaka (+2 nektar w Lesie), dalej wszyscy składają jaja ---
    g.send({ type: "PERFORM_ACTION", actionId: "zagraj_ptaka" });
    assert.equal(g.state.last_action?.playerId, ALA);
    assert.ok(g.state.last_action?.triggers.includes("Wydany nektar kładziesz w siedlisku ptaka"), "przypomnienie z Oceanii");
    assert.equal(current(g.state), BOB, "tura przechodzi po 1 akcji");
    g.send({ type: "ADJUST_VAR", varId: "nektar_las", delta: 1, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "nektar_las", delta: 1, playerId: ALA });
    const layEggs = () => {
      const who = current(g.state);
      g.send({ type: "PERFORM_ACTION", actionId: "zloz_jaja" });
      g.send({ type: "ADJUST_VAR", varId: "jaja", delta: 1, playerId: who });
    };
    while (phaseOf(g.state) === "playing") layEggs();
    assert.equal(g.state.phase, "round_end");
    g.fail({ type: "PERFORM_ACTION", actionId: "zloz_jaja" }, "wrong_phase");
    g.send({ type: "ADJUST_VAR", varId: "cel_rundy", delta: 4, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "cel_rundy", delta: 2, playerId: BOB });
    g.send({ type: "END_ROUND" });
    assert.deepEqual([g.state.round, current(g.state), g.state.budgets], [2, BOB, { p0: 7, p1: 7 }], "rotacja: rundę 2 zaczyna Bob");
    assert.equal(g.state.player_vars[ALA].cel_rundy, 0, "zmienna rundowa wyzerowana");
    assert.deepEqual(g.state.round_archive[ALA].cel_rundy, [4]);

    // --- runda 2: moc ptaka daje Ali dodatkową akcję (+1 do budżetu) ---
    g.send({ type: "ADJUST_BUDGET", delta: 1, playerId: ALA });
    const order: string[] = [];
    while (phaseOf(g.state) === "playing") {
      order.push(current(g.state) === ALA ? "A" : "B");
      layEggs();
    }
    assert.equal(order.join(""), "BABABABABABABAA", "po wyczerpaniu budżetu Boba Ala gra dalej sama");
    g.send({ type: "ADJUST_VAR", varId: "cel_rundy", delta: 5, playerId: BOB });
    g.send({ type: "END_ROUND" });

    // --- runda 3: korekta licznika w trakcie gry (bez cofania tur) ---
    assert.equal(current(g.state), ALA);
    while (phaseOf(g.state) === "playing") layEggs();
    g.send({ type: "ADJUST_VAR", varId: "nektar_laka", delta: 1, playerId: BOB });
    g.send({ type: "ADJUST_VAR", varId: "cel_rundy", delta: 3, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "cel_rundy", delta: 3, playerId: BOB });
    g.send({ type: "END_ROUND" });

    // --- runda 4 i koniec gry ---
    assert.deepEqual([g.state.round, current(g.state), g.state.budgets], [4, BOB, { p0: 5, p1: 5 }]);
    while (phaseOf(g.state) === "playing") layEggs();
    g.send({ type: "ADJUST_VAR", varId: "cel_rundy", delta: 5, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "cel_rundy", delta: 1, playerId: BOB });
    g.send({ type: "END_ROUND" });
    assert.equal(g.state.phase, "game_end", "po 4. rundzie: przypomnienia końcowe");
    g.send({ type: "FINISH_GAME" });
    assert.equal(g.state.phase, "finished");

    // --- UNDO przez granicę rundy i ponowne przejście ---
    const finished = g.state;
    g.send({ type: "UNDO" });
    assert.equal(g.state.phase, "game_end");
    g.send({ type: "UNDO" });
    assert.deepEqual([g.state.phase, g.state.round, g.state.player_vars[ALA].cel_rundy, g.state.round_archive[ALA].cel_rundy], ["round_end", 4, 5, [4, 0, 3]]);
    g.send({ type: "END_ROUND" });
    g.send({ type: "FINISH_GAME" });
    assert.deepEqual(g.state, finished, "po cofnięciu i powtórzeniu: identyczny stan");

    // --- eksport do arkusza i wynik ---
    assert.equal(g.state.player_vars[ALA].jaja, 26, "8+7+6+5 akcji +1 dodatkowa −1 ptak");
    assert.equal(g.state.player_vars[BOB].jaja, 26);
    const exported = exportFlowToScoreSheet(flow, g.state, g.rec.manifest_snapshot);
    assert.deepEqual(exported[ALA], { eggs: 26, cached_food: 0, tucked_cards: 0, round_goals: [4, 0, 3, 5], nectar_forest: 2, nectar_grassland: 0, nectar_wetland: 0 });
    assert.deepEqual(exported[BOB].round_goals, [2, 5, 3, 1]);
    g.rec = M.setInput(g.rec, ALA, "birds", [10]); // wpis gracza przed mostkiem zostaje
    const sheet = M.applyFlowToScoreSheet(g.rec);
    assert.deepEqual(sheet.inputs[ALA].birds, [10]);
    const res = M.calculate(sheet);
    // Ala: 10 ptaki + 26 jaj + 12 cele + 5 (nektar Las, 1. miejsce) = 53; Bob: 26 + 11 + 5 (nektar Łąka) = 42
    assert.deepEqual(res.totals, { p0: 53, p1: 42 });
    // Arkusz można dalej poprawiać ręcznie.
    assert.equal(M.calculate(M.setInput(sheet, BOB, "eggs", 30)).totals[BOB], 46);
  });

  it("odtworzenie z samej listy zdarzeń daje ten sam stan (zapis = zdarzenia)", () => {
    const g = session(T.wingspanBase, []);
    g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "jedzenie_start", delta: 5, playerId: BOB });
    g.send({ type: "COMPLETE_SETUP" });
    for (let i = 0; i < 5; i++) g.send({ type: "PERFORM_ACTION", actionId: "dobierz_karty" });
    const fromEvents = replayFlow(wingspanFlow, [ALA, BOB], g.rec.flow_state!.events);
    assert.deepEqual(fromEvents.state, g.state);
    assert.deepEqual(fromEvents.skipped, []);
    assert.equal(g.rec.flow_state!.events.length, 8);
    assert.ok(JSON.stringify(g.rec.flow_state).length < 800, "zapis to krótka lista zdarzeń");
  });
});

// ======================= Azul =======================

describe("symulacja: Azul (manual_end, manual_pick, mur + podłoga)", () => {
  it("wybór 1. gracza → rundy do ręcznego końca → kara za znacznik → eksport do wiersza rundowego", () => {
    const g = session(T.azul, []);
    g.fail({ type: "COMPLETE_SETUP" }, "first_player_required");
    g.send({ type: "COMPLETE_SETUP", firstPlayerId: ALA });
    assert.equal(current(g.state), ALA);

    // Runda 1: pięć tur na zmianę; Bob pierwszy bierze ze środka (znacznik → podłoga).
    for (let t = 0; t < 5; t++) g.send({ type: "PERFORM_ACTION", actionId: "wez_kafelki" });
    assert.equal(g.state.phase, "playing", "bez budżetu runda trwa do ręcznego końca");
    assert.equal(g.state.turn, 6);
    g.send({ type: "ADJUST_VAR", varId: "podloga", delta: 1, playerId: BOB });
    g.send({ type: "ADJUST_VAR", varId: "podloga", delta: 2, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "punkty_muru", delta: 7, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "punkty_muru", delta: 5, playerId: BOB });
    g.fail({ type: "END_ROUND" }, "first_player_required");
    g.send({ type: "END_ROUND", nextFirstPlayerId: BOB });
    assert.deepEqual([g.state.round, current(g.state)], [2, BOB], "zaczyna gracz ze znacznikiem");

    // Runda 2: podłoga ograniczona do 7 pól (max).
    g.send({ type: "PERFORM_ACTION", actionId: "wez_kafelki" });
    g.send({ type: "ADJUST_VAR", varId: "podloga", delta: 9, playerId: ALA });
    assert.equal(g.state.player_vars[ALA].podloga, 7, "zmienna nie wychodzi poza max");
    g.send({ type: "ADJUST_VAR", varId: "podloga", delta: -3, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "punkty_muru", delta: 3, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "punkty_muru", delta: 9, playerId: BOB });
    g.send({ type: "END_ROUND", last: true });
    assert.equal(g.state.phase, "game_end", "ostatnia runda bez stałej liczby rund");
    g.send({ type: "ADJUST_VAR", varId: "pelne_rzedy", delta: 1, playerId: ALA });
    g.send({ type: "ADJUST_VAR", varId: "pelne_kolumny", delta: 1, playerId: BOB });
    g.send({ type: "FINISH_GAME" });

    const exported = exportFlowToScoreSheet(azulFlow, g.state, g.rec.manifest_snapshot);
    assert.deepEqual(exported[ALA].rounds, [{ main: 7, penalty: 2 }, { main: 3, penalty: 4 }]);
    assert.deepEqual(exported[BOB].rounds, [{ main: 5, penalty: 1 }, { main: 9, penalty: 0 }]);
    const res = M.calculate(M.applyFlowToScoreSheet(g.rec));
    assert.deepEqual(res.round_details[ALA].rounds, [5, -3], "7−2 i 3−6");
    // Ala: 5 − 3 + 2 (rząd) = 4; Bob: (5 − 1) + 9 + 7 (kolumna) = 20
    assert.deepEqual(res.totals, { p0: 4, p1: 20 });
  });

  it("koniec gry w trakcie rundy: runda trafia do arkusza tylko, jeśli coś się w niej wydarzyło", () => {
    const g = session(T.azul, []);
    g.send({ type: "COMPLETE_SETUP", firstPlayerId: BOB });
    g.send({ type: "ADJUST_VAR", varId: "punkty_muru", delta: 4, playerId: ALA });
    g.send({ type: "END_ROUND", nextFirstPlayerId: ALA });
    g.send({ type: "FINISH_GAME" }); // runda 2 jest pusta
    assert.deepEqual(g.state.round_archive[ALA].punkty_muru, [4]);
    const h = session(T.azul, []);
    h.send({ type: "COMPLETE_SETUP", firstPlayerId: BOB });
    h.send({ type: "ADJUST_VAR", varId: "punkty_muru", delta: 4, playerId: ALA });
    h.send({ type: "FINISH_GAME" }); // gra przerwana w trakcie rundy 1
    assert.deepEqual(h.state.round_archive[ALA].punkty_muru, [4]);
  });
});

// ======================= przypadki brzegowe silnika =======================

const simple = (over: Partial<GameFlowSpec> = {}, rounds: Partial<GameFlowSpec["rounds"]> = {}): GameFlowSpec => ({
  version: 1,
  variables: [{ id: "x", label: "X", scope: "player", initial: 0, min: 0, maps_to_score_row: "pts" }],
  setup: [],
  rounds: { mode: "fixed_budget", count: 2, budgets_per_round: [2, 2], turn_order: "sequential", first_player_rule: "fixed", ...rounds },
  turn_actions: [{ id: "a", label: "A", action_cost: 1, steps: [], triggers: [] }, { id: "big", label: "Duża", action_cost: 2, steps: [], triggers: ["Pamiętaj!"] }],
  end_of_round: [],
  end_of_game: [],
  ...over,
});
const simpleManifest = (flow: GameFlowSpec): GameManifest => ({
  meta: { schema_version: "1.0", game_id: "t", title: "T", players: { min: 2, max: 4 } },
  rules: { win_condition: "highest", tie_breakers: [] },
  rows: [{ id: "pts", label: "Punkty", module: "direct_sum", params: { input_mode: "single", allow_negative: false } }, { id: "rt", label: "Rundy", module: "round_tracker", params: { rounds: 2, sub_module: "direct_sum", sub_params: { input_mode: "single", allow_negative: false } } }],
  manual_bonus: { enabled: true, label: "K" },
  flow,
});

function run(flow: GameFlowSpec, events: FlowEvent[], ids = [ALA, BOB]) {
  let persisted: PersistedFlowState = EMPTY_PERSISTED;
  let last: ReturnType<typeof dispatchFlow> | null = null;
  for (const e of events) {
    last = dispatchFlow(flow, ids, persisted, e);
    persisted = last.persisted;
  }
  return { last: last!, persisted, state: replayFlow(flow, ids, persisted.events).state };
}

describe("silnik: przypadki brzegowe", () => {
  it("za mało akcji na drogą akcję; ostatnia akcja kończy rundę", () => {
    const r = run(simple(), [{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "a" }, { type: "PERFORM_ACTION", actionId: "a" }, { type: "PERFORM_ACTION", actionId: "big" }]);
    assert.equal(r.last.ok, false, "Ala ma 1 akcję, a „Duża” kosztuje 2");
    if (!r.last.ok) assert.equal(r.last.error.code, "no_budget");
    assert.equal(r.persisted.events.length, 3, "odrzucone nie trafia do listy");
    const r2 = run(simple(), [{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "big" }, { type: "PERFORM_ACTION", actionId: "big" }]);
    assert.equal(r2.state.phase, "round_end");
    assert.equal(r2.state.last_action?.triggers[0], "Pamiętaj!");
  });
  it("odjęcie budżetu kończy rundę; dodanie po końcu rundy wraca do gry", () => {
    const r = run(simple(), [{ type: "COMPLETE_SETUP" }, { type: "ADJUST_BUDGET", delta: -2, playerId: ALA }, { type: "ADJUST_BUDGET", delta: -5, playerId: BOB }]);
    assert.deepEqual([r.state.phase, r.state.budgets], ["round_end", { p0: 0, p1: 0 }], "budżet nie schodzi poniżej 0");
    const back = run(simple(), [{ type: "COMPLETE_SETUP" }, { type: "ADJUST_BUDGET", delta: -2, playerId: ALA }, { type: "ADJUST_BUDGET", delta: -2, playerId: BOB }, { type: "ADJUST_BUDGET", delta: 1, playerId: BOB }]);
    assert.deepEqual([back.state.phase, current(back.state)], ["playing", BOB]);
    const skip = run(simple(), [{ type: "COMPLETE_SETUP" }, { type: "ADJUST_BUDGET", delta: -2, playerId: ALA }]);
    assert.equal(current(skip.state), BOB, "gracz bez akcji jest pomijany");
  });
  it("pas (END_TURN) i fixed: 1. gracz bez zmian między rundami", () => {
    const r = run(simple(), [{ type: "COMPLETE_SETUP" }, { type: "END_TURN" }, { type: "PERFORM_ACTION", actionId: "big" }]);
    assert.equal(r.state.budgets[BOB], 0);
    assert.equal(current(r.state), ALA);
    const r2 = run(simple(), [{ type: "COMPLETE_SETUP" }, { type: "END_ROUND" }]);
    assert.deepEqual([r2.state.round, current(r2.state)], [2, ALA], "first_player_rule fixed");
  });
  it("kilka akcji w turze (actions_per_turn)", () => {
    const r = run(simple({}, { budgets_per_round: [3, 3], actions_per_turn: 2 }), [{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "a" }]);
    assert.equal(current(r.state), ALA);
    const r2 = run(simple({}, { budgets_per_round: [3, 3], actions_per_turn: 2 }), [{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "a" }, { type: "PERFORM_ACTION", actionId: "a" }]);
    assert.equal(current(r2.state), BOB);
  });
  it("tury jednoczesne: jeden przycisk przesuwa cały stół", () => {
    const flow = simple({}, { turn_order: "simultaneous", count: 3, budgets_per_round: [3, 3, 3], first_player_rule: "rotate_clockwise" });
    const r = run(flow, [{ type: "COMPLETE_SETUP" }, { type: "END_TURN" }, { type: "END_TURN" }, { type: "END_TURN" }]);
    assert.deepEqual([r.state.phase, r.state.turn, r.state.budgets], ["round_end", 4, { p0: 0, p1: 0 }]);
    const noPlayer = run(flow, [{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "a" }]);
    assert.equal(noPlayer.last.ok, false, "przy turach jednoczesnych akcja wymaga gracza");
    const withPlayer = run(flow, [{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "a", playerId: BOB }]);
    assert.deepEqual([withPlayer.state.action_counts[BOB].a, withPlayer.state.budgets[BOB]], [1, 3], "akcja zapisana, budżet zużywa przycisk tury");
  });
  it("czytnik kart: CARD_SCANNED działa jak kliknięcie akcji; nieznana karta jest odrzucana", () => {
    const flow = simple({ cards: { "04A1B2C3": { name: "Sowa", action_id: "big" }, notatka: { name: "Tylko opis" } } });
    const r = run(flow, [{ type: "COMPLETE_SETUP" }, { type: "CARD_SCANNED", cardId: "04A1B2C3" }]);
    assert.deepEqual([r.state.budgets[ALA], r.state.action_counts[ALA].big, current(r.state)], [0, 1, BOB]);
    assert.equal(r.persisted.events[1].type, "CARD_SCANNED", "w historii zostaje oryginalne zdarzenie");
    const byUid = run(flow, [{ type: "COMPLETE_SETUP" }, { type: "CARD_SCANNED", cardId: "x", rawUid: "04A1B2C3" }]);
    assert.equal(byUid.state.action_counts[ALA].big, 1);
    for (const cardId of ["nieznana", "notatka"]) {
      const bad = run(flow, [{ type: "COMPLETE_SETUP" }, { type: "CARD_SCANNED", cardId }]);
      assert.equal(bad.last.ok, false);
      assert.equal(bad.persisted.events.length, 1);
    }
  });
  it("UNDO bez historii, zdarzenia w złej fazie, nieznani gracze i zmienne", () => {
    const flow = simple();
    for (const [events, code] of [
      [[{ type: "UNDO" }], "nothing_to_undo"],
      [[{ type: "PERFORM_ACTION", actionId: "a" }], "wrong_phase"],
      [[{ type: "COMPLETE_SETUP" }, { type: "COMPLETE_SETUP" }], "wrong_phase"],
      [[{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "zzz" }], "unknown_action"],
      [[{ type: "COMPLETE_SETUP" }, { type: "ADJUST_VAR", varId: "zzz", delta: 1 }], "unknown_var"],
      [[{ type: "COMPLETE_SETUP" }, { type: "ADJUST_BUDGET", delta: 1, playerId: "obcy" }], "unknown_player"],
      [[{ type: "FINISH_GAME" }], "wrong_phase"],
      [[{ type: "COMPLETE_SETUP" }, { type: "FINISH_GAME" }, { type: "ADJUST_VAR", varId: "x", delta: 1 }], "wrong_phase"],
      [[{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "a", playerId: BOB }], "wrong_phase"],
    ] as [FlowEvent[], string][]) {
      const r = run(flow, events);
      assert.equal(r.last.ok, false, JSON.stringify(events));
      if (!r.last.ok) assert.equal(r.last.error.code, code, JSON.stringify(events));
    }
  });
  it("zdarzenia nieważne po edycji szablonu są pomijane przy odtwarzaniu", () => {
    const flow = simple();
    const r = run(flow, [{ type: "COMPLETE_SETUP" }, { type: "PERFORM_ACTION", actionId: "big" }, { type: "PERFORM_ACTION", actionId: "a" }]);
    const edited = simple({ turn_actions: [flow.turn_actions[0]] }); // akcja „big” usunięta
    const re = replayFlow(edited, [ALA, BOB], r.persisted.events);
    assert.deepEqual(re.skipped, [1]);
    assert.equal(re.state.action_counts[ALA].a, 1);
  });
  it("stan jest niemutowalny: poprzedni stan nie zmienia się po zdarzeniu", () => {
    const flow = simple();
    const s0 = initFlow(flow, [ALA, BOB]);
    const copy = structuredClone(s0);
    dispatchFlow(flow, [ALA, BOB], EMPTY_PERSISTED, { type: "ADJUST_VAR", varId: "x", delta: 3, playerId: ALA }, s0);
    assert.deepEqual(s0, copy);
  });
  it("reguła sumy w przygotowaniu raportuje każdego gracza", () => {
    const flow = simple({ setup: [{ id: "s", label: "Suma", kind: "sum_budget", variable_ids: ["x"], target_sum: 2 }] });
    const s = initFlow(flow, [ALA, BOB]);
    assert.deepEqual(setupProblems(flow, s).map((p) => [p.playerId, p.sum]), [[ALA, 0], [BOB, 0]]);
  });
});

// ======================= walidator =======================

describe("validateFlow", () => {
  it("szablony z pakietu: bez błędów i ostrzeżeń, próbna runda przechodzi", () => {
    for (const m of [T.wingspanBase, composeManifest(T.wingspanBase, [T.wingspanOceania]), T.azul]) {
      const v = validateFlow(m.flow!, m);
      assert.deepEqual([v.errors, v.warnings], [[], []], m.meta.title);
      assert.equal(v.dry_run?.ok, true);
      assert.ok(v.dry_run!.log.some((l) => l.startsWith("Eksport do punktacji")));
    }
  });
  it("wykrywa błędy spójności schematu", () => {
    const cases: [Partial<GameFlowSpec>, Partial<GameFlowSpec["rounds"]>, RegExp][] = [
      [{ turn_actions: [{ id: "a", label: "A", action_cost: 1, steps: [], triggers: [], quick_deltas: [{ var_id: "brak", delta: 1, label: "+1" }] }] }, {}, /nieistniejącą zmienną „brak”/],
      [{ variables: [{ id: "x", label: "X", scope: "player", initial: 0, maps_to_score_row: "nie_ma" }] }, {}, /„nie_ma” nie istnieje/],
      [{ variables: [{ id: "r", label: "R", scope: "round", initial: 0, maps_to_score_row: "pts" }] }, {}, /musi wskazywać wiersz rundowy/],
      [{ variables: [{ id: "x", label: "X", scope: "player", initial: 0, maps_to_score_row: "rt" }] }, {}, /użyj zasięgu round/],
      [{ variables: [{ id: "x", label: "X", scope: "player", initial: 0, maps_to_score_row: "pts" }, { id: "y", label: "Y", scope: "player", initial: 0, maps_to_score_row: "pts" }] }, {}, /dwie zmienne/],
      [{ variables: [{ id: "x", label: "X", scope: "player", initial: 5, max: 3 }] }, {}, /powyżej max/],
      [{}, { budgets_per_round: [2] }, /nie zgadza się z liczbą rund/],
      [{}, { budgets_per_round: undefined }, /wymaga budżetów/],
      [{ turn_actions: [{ id: "a", label: "A", action_cost: 0, steps: [], triggers: [] }] }, {}, /koszcie 0/],
      [{ turn_actions: [{ id: "a", label: "A", action_cost: 5, steps: [], triggers: [] }] }, {}, /Żadnej akcji nie da się wykonać/],
      [{ turn_actions: Array.from({ length: 7 }, (_, i) => ({ id: `a${i}`, label: "A", action_cost: 1, steps: [], triggers: [] })) }, {}, /Za dużo akcji/],
      [{ turn_actions: [{ id: "a", label: "A", action_cost: 1, steps: ["1", "2", "3", "4"], triggers: [] }] }, {}, /4 kroków; limit to 3/],
      [{ setup: [{ id: "s", label: "S", kind: "sum_budget", variable_ids: ["r"], target_sum: 3 }], variables: [{ id: "r", label: "R", scope: "round", initial: 0 }] }, {}, /musi mieć zasięg player/],
      [{ cards: { k: { name: "K", action_id: "nie_ma" } } }, {}, /akcja „nie_ma” nie istnieje/],
      [{ variables: [{ id: "r", label: "R", scope: "round", initial: 0, maps_to_score_row: "rt", score_part: "penalty" }] }, {}, /nie ma kary w rundzie/],
    ];
    for (const [over, rounds, re] of cases) {
      const flow = simple(over, rounds);
      const v = validateFlow(flow, simpleManifest(flow));
      assert.ok(v.errors.some((e) => re.test(e)), `${re}: ${JSON.stringify(v.errors)}`);
      assert.equal(v.dry_run, undefined, "przy błędach schematu próbna runda się nie uruchamia");
    }
  });
  it("próbna runda przechodzi także dla tur jednoczesnych i trybu manual_end", () => {
    for (const rounds of [{ turn_order: "simultaneous" as const }, { mode: "manual_end" as const, budgets_per_round: undefined }]) {
      const flow = simple({}, rounds);
      const v = validateFlow(flow, simpleManifest(flow));
      assert.deepEqual(v.errors, [], JSON.stringify(rounds));
      assert.equal(v.dry_run?.ok, true);
    }
  });
});

// ======================= sanityzacja, nakładki, zgodność wsteczna =======================

describe("sanityzacja i nakładki flow", () => {
  it("brudne wejście (np. z AI) daje formę kanoniczną", () => {
    const w: string[] = [];
    const f = sanitizeFlow({
      variables: [{ id: "Nektar Łąka", label: "Nektar", scope: "cokolwiek", initial: "2", min: "5", max: 1 }, { label: "" }],
      setup: ["Rozłóż planszę", { kind: "sum_budget", label: "Suma", variable_ids: ["Nektar Łąka"], target_sum: "5" }],
      rounds: { mode: "fixed_budget", count: "4", budgets_per_round: ["8", 7, -1], turn_order: "x" },
      turn_actions: [{ label: "Zagraj ptaka", steps: ["a", "", 3], quick_deltas: [{ var_id: "nektar_laka", delta: "1" }, { var_id: "x", delta: 0 }] }],
      end_of_round: ["Koniec", ""],
    }, w);
    assert.deepEqual(f!.variables, [{ id: "nektar_laka", label: "Nektar", scope: "player", initial: 2, min: 1, max: 5 }]);
    assert.deepEqual(f!.setup, [{ id: "krok_1", label: "Rozłóż planszę", kind: "checklist" }, { id: "krok_2", label: "Suma", kind: "sum_budget", variable_ids: ["nektar_laka"], target_sum: 5 }]);
    assert.deepEqual(f!.rounds, { mode: "fixed_budget", turn_order: "sequential", first_player_rule: "rotate_clockwise", count: 4, budgets_per_round: [8, 7] });
    assert.deepEqual(f!.turn_actions[0], { id: "zagraj_ptaka", label: "Zagraj ptaka", action_cost: 1, steps: ["a"], triggers: [], quick_deltas: [{ var_id: "nektar_laka", delta: 1, label: "+1 nektar_laka" }] });
    assert.deepEqual(f!.end_of_round, ["Koniec"]);
    assert.ok(w.length >= 3);
  });
  it("szablony z pakietu są w formie kanonicznej (sanityzacja nic nie zmienia)", () => {
    assert.deepEqual(sanitizeFlow(wingspanFlow), wingspanFlow);
    assert.deepEqual(sanitizeFlow(azulFlow), azulFlow);
    assert.deepEqual(sanitizeFlowPatch(wingspanOceaniaFlow), wingspanOceaniaFlow);
    assert.deepEqual(sanitizeManifest(T.azul).manifest.flow, azulFlow, "sanitizeManifest zachowuje flow");
  });
  it("Oceania dokłada zmienne, przypomnienia i szybkie przyciski bez zmiany gry bazowej", () => {
    const m = composeManifest(T.wingspanBase, [T.wingspanOceania]);
    const play = m.flow!.turn_actions.find((a) => a.id === "zagraj_ptaka")!;
    assert.equal(play.quick_deltas!.length, 4);
    assert.equal(play.triggers.length, 3);
    assert.equal(T.wingspanBase.flow!.turn_actions[0].quick_deltas!.length, 1, "baza nietknięta");
    assert.equal(composeManifest(T.wingspanBase, [T.wingspanEurope]).flow!.variables.length, wingspanFlow.variables.length);
  });
  it("nakładka flow: błędy odwołań, zastąpienie i zmiana rund", () => {
    const patch = (flow: object, target = "azul") => ({ patch_id: "x", target_game_id: target, type: "variant" as const, title: "X", priority: 10, exclusive_group: null, operations: { flow } });
    assert.throws(() => composeManifest(T.sevenWonders, [patch({ add_end_of_round: ["a"] }, "7-wonders")]), /nie ma Asystenta/);
    assert.throws(() => composeManifest(T.azul, [patch({ extend_actions: [{ action_id: "nie_ma", steps: ["x"] }] })]), /brak akcji/);
    assert.throws(() => composeManifest(T.azul, [patch({ add_variables: [{ id: "podloga", label: "x", scope: "round", initial: 0 }] })]), /już istnieje/);
    const solo = composeManifest(T.sevenWonders, [patch({ replace: simple() }, "7-wonders")]);
    assert.equal(solo.flow!.turn_actions.length, 2);
    const fast = composeManifest(T.azul, [patch({ modify_rounds: { first_player_rule: "rotate_clockwise" } })]);
    assert.equal(fast.flow!.rounds.first_player_rule, "rotate_clockwise");
    assert.equal(fast.flow!.rounds.mode, "manual_end");
  });
  it("end_game_question: przycięcie spacji, limit długości, puste pole znika, zmiana nakładką", () => {
    const w: string[] = [];
    const base = { turn_actions: [{ label: "A" }] };
    assert.equal(sanitizeFlow({ ...base, rounds: { end_game_question: "  Ktoś   skończył\nrząd?  " } }, w)!.rounds.end_game_question, "Ktoś skończył rząd?");
    assert.equal("end_game_question" in sanitizeFlow({ ...base, rounds: { end_game_question: "   " } })!.rounds, false);
    assert.equal("end_game_question" in sanitizeFlow({ ...base, rounds: { end_game_question: 42 } })!.rounds, false);
    const long = sanitizeFlow({ ...base, rounds: { end_game_question: "x".repeat(300) } }, w)!.rounds.end_game_question!;
    assert.equal(long.length, END_GAME_QUESTION_MAX);
    assert.ok(w.some((x) => /przycięto/.test(x)));
    assert.equal(azulFlow.rounds.end_game_question, "Ktoś ukończył poziomy rząd muru?");
    const p = sanitizeFlowPatch({ modify_rounds: { end_game_question: " Koniec? " } })!;
    assert.deepEqual(p.modify_rounds, { end_game_question: "Koniec?" });
    const m = composeManifest(T.azul, [{ patch_id: "q", target_game_id: "azul", type: "variant", title: "Q", priority: 10, exclusive_group: null, operations: { flow: p } }]);
    assert.equal(m.flow!.rounds.end_game_question, "Koniec?");
  });
  it("end_game_question przy stałej liczbie rund: ostrzeżenie walidatora (pytanie się nie pokaże)", () => {
    const withCount = { ...wingspanFlow, rounds: { ...wingspanFlow.rounds, end_game_question: "Koniec?" } };
    const v = validateFlow(withCount, T.wingspanBase);
    assert.deepEqual(v.errors, []);
    assert.ok(v.warnings.some((x) => /end_game_question/.test(x)));
    assert.ok(!validateFlow(azulFlow, T.azul).warnings.some((x) => /end_game_question/.test(x)));
  });
});

describe("zgodność wsteczna", () => {
  it("gry bez flow i partie bez Asystenta działają jak dotąd", () => {
    for (const g of T.STARTER_GAMES.filter((x) => !["wingspan-base", "azul"].includes(x.meta.game_id))) assert.equal(g.flow, undefined, g.meta.game_id);
    const plain = M.createMatch(T.wingspanBase, [], wingPatches, players);
    assert.equal(plain.flow_state, undefined, "domyślnie „Tylko policz punkty”");
    assert.equal(M.flowStateOf(plain), null);
    assert.throws(() => M.flowDispatch(plain, { type: "COMPLETE_SETUP" }), /bez Asystenta/);
    assert.equal(M.applyFlowToScoreSheet(plain), plain);
    const noFlowGame = M.createMatch(T.sevenWonders, [], [], players, new Date(), { assistant: true });
    assert.equal(noFlowGame.flow_state, undefined, "gra bez flow: Asystent niedostępny");
  });
  it("partia z Asystentem przechodzi przez kopię zapasową; uszkodzony zapis Asystenta jest pomijany", () => {
    const g = session(T.azul, []);
    g.send({ type: "COMPLETE_SETUP", firstPlayerId: ALA });
    g.send({ type: "PERFORM_ACTION", actionId: "wez_kafelki" });
    const b = backupBundle({ games: [], patches: [], matches: [g.rec], players: [], settings: {} });
    const { bundle } = parseBundle(JSON.parse(JSON.stringify(b)));
    const back = bundle.matches![0] as unknown as M.MatchRecord;
    assert.deepEqual(M.flowStateOf(back)!.state, g.state);
    const broken = parseBundle(JSON.parse(JSON.stringify({ ...b, matches: [{ ...g.rec, flow_state: { events: "zepsute" } }] })));
    assert.equal((broken.bundle.matches![0] as any).flow_state, undefined);
    assert.ok(broken.warnings.some((w) => /Asystenta/.test(w)));
  });
});

for (const game of [T.wingspanBase, T.azul]) {
  it(game.meta.game_id + " · sprawdzanie przypomnień, odtworzenie i cofanie bez dodatkowej tury", () => {
    const g = session(game, []);
    const wing = game === T.wingspanBase;
    const actionId = wing ? "zagraj_ptaka" : "wez_kafelki";
    const check = { type: "CHECK_TRIGGER", index: 0, checked: true } as const;
    g.fail(check, "wrong_phase");
    if (wing) for (const playerId of [ALA, BOB])
      g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId });
    g.send({ type: "COMPLETE_SETUP", firstPlayerId: ALA });
    const before = g.send({ type: "PERFORM_ACTION", actionId });
    g.fail({ ...check, index: 99 }, "unknown_action");
    g.send(check);
    assert.deepEqual(g.state.last_action?.checked, [0]);
    assert.equal(before.last_action?.checked, undefined);
    assert.equal(g.state.turn, before.turn);
    assert.deepEqual(g.state.budgets, before.budgets);
    assert.deepEqual(M.flowStateOf(g.rec)!.state, g.state);
    g.send({ ...check, checked: false });
    assert.deepEqual(g.state.last_action?.checked, []);
    g.send({ type: "UNDO" });
    assert.deepEqual(g.state.last_action?.checked, [0]);
    g.send({ type: "PERFORM_ACTION", actionId });
    assert.equal(g.state.last_action?.checked, undefined);
  });
}
