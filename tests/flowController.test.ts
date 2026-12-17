// Etap 2 Asystenta: model ekranu (flowController) i przejście do arkusza, bez DOM.
// Scenariusze z tego pliku powtarza w przeglądarce e2e/assistant.playwright.js.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import type { FlowEvent, FlowState, GameFlowSpec, GameManifest } from "../src/engine/index.ts";
import * as FC from "../src/app/flowController.ts";
import * as M from "../src/app/match.ts";
import * as T from "../src/games/templates.ts";

const players = [{ id: "p0", name: "Ania" }, { id: "p1", name: "Bob" }];

function session(game: GameManifest, patchIds: string[] = []) {
  let rec = M.createMatch(game, patchIds, M.patchesFor(game.meta.game_id, T.STARTER_PATCHES), players, new Date("2026-12-16T18:00:00Z"), { assistant: true });
  let state = M.flowStateOf(rec)!.state;
  const spec = rec.manifest_snapshot.flow!;
  const send = (e: FlowEvent): FlowState => {
    const r = M.flowDispatch(rec, e, state);
    assert.ok(r.result.ok, `${e.type}: ${!r.result.ok ? r.result.error.message : ""}`);
    rec = r.rec;
    state = r.result.state;
    return state;
  };
  return { spec, send, get rec() { return rec; }, get state() { return state; } };
}

/** Kliknięcie przycisku akcji o danym id (tak jak widok: zdarzenie z modelu). */
const click = (g: ReturnType<typeof session>, actionId: string) => g.send(FC.actionButtons(g.spec, g.state, null).find((a) => a.id === actionId)!.event);

describe("flowController: Na Skrzydłach", () => {
  it("pasek rundy i tury, liczba akcji w odmianie", () => {
    const g = session(T.wingspanBase);
    assert.equal(FC.statusLine(g.spec, g.state, players), "Przygotowanie gry");
    g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 3, playerId: "p0" });
    g.send({ type: "ADJUST_VAR", varId: "jedzenie_start", delta: 2, playerId: "p0" });
    g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId: "p1" });
    g.send(FC.startEvent(g.state, "p1"));
    assert.equal(FC.statusLine(g.spec, g.state, players), "Runda 1/4 · Tura: Bob · Pozostało: 8 akcji");
    click(g, "zloz_jaja");
    assert.equal(FC.statusLine(g.spec, g.state, players), "Runda 1/4 · Tura: Ania · Pozostało: 8 akcji");
    assert.deepEqual([1, 2, 4, 5, 12, 22, 25].map(FC.actionsWord), ["1 akcja", "2 akcje", "4 akcje", "5 akcji", "12 akcji", "22 akcje", "25 akcji"]);
  });

  it("przygotowanie: suma kart i pożywienia na gracza, start z wyborem 1. gracza", () => {
    const g = session(T.wingspanBase);
    let rule = FC.sumRules(g.spec, g.state, players)[0];
    assert.equal(rule.target, 5);
    assert.deepEqual(rule.rows.map((r) => [r.name, r.sum, r.ok]), [["Ania", 0, false], ["Bob", 0, false]]);
    assert.equal(rule.rows[0].cells[0].canDec, false, "min 0: przycisk − wyłączony");
    const cell = rule.rows[0].cells[0];
    g.send(FC.adjustEvent(cell, 1));
    rule = FC.sumRules(g.spec, g.state, players)[0];
    assert.equal(rule.rows[0].sum, 1);
    assert.equal(rule.rows[1].sum, 0, "korekta trafia do wskazanego gracza, nie do gracza z turą");
    const r = M.flowDispatch(g.rec, FC.startEvent(g.state, "p0"), g.state);
    assert.equal(r.result.ok, false, "start blokuje niespełniona suma");
    assert.deepEqual(FC.startEvent(g.state, "p1"), { type: "COMPLETE_SETUP", firstPlayerId: "p1" });
    assert.equal(FC.randomPlayer(["a", "b", "c"], () => 0.999), "c");
    assert.equal(FC.randomPlayer(["a", "b", "c"], () => 0), "a");
  });

  it("ostatnia akcja: przypomnienia i szybkie przyciski dla gracza, który ją wykonał", () => {
    const g = session(T.wingspanBase, ["wingspan-exp-oceania"]);
    for (const pid of ["p0", "p1"]) g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId: pid });
    g.send(FC.startEvent(g.state, "p0"));
    click(g, "zagraj_ptaka"); // Ania; tura przechodzi do Boba
    const card = FC.lastActionCard(g.spec, g.state, players)!;
    assert.equal(card.playerName, "Ania");
    assert.equal(card.label, "Zagraj ptaka");
    assert.equal(card.triggers.length, 3);
    assert.deepEqual(card.quick.map((q) => q.label), ["−1 jajo (koszt)", "+1 nektar (Las)", "+1 nektar (Łąka)", "+1 nektar (Mokradła)"]);
    assert.equal(card.quick[0].disabled, true, "0 jaj: −1 wyłączone");
    g.send(card.quick[1].event);
    assert.equal(g.state.player_vars.p0.nektar_las, 1, "nektar Ani, choć turę ma już Bob");
    assert.equal(g.state.player_vars.p1.nektar_las, 0);
    assert.equal(FC.lastActionCard(g.spec, g.state, players)!.quick[1].current, "Wydany nektar (Las): 1");
  });

  it("przycisk akcji wyłączony, gdy koszt przekracza budżet; budżet i koniec rundy", () => {
    const g = session(T.wingspanBase);
    const expensive: GameFlowSpec = { ...g.spec, turn_actions: [...g.spec.turn_actions, { id: "drogie", label: "Drogie", action_cost: 9, steps: [], triggers: [] }] };
    for (const pid of ["p0", "p1"]) g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId: pid });
    g.send(FC.startEvent(g.state, "p0"));
    const buttons = FC.actionButtons(expensive, g.state, null);
    assert.equal(buttons.find((b) => b.id === "drogie")!.disabled, true);
    assert.equal(buttons.find((b) => b.id === "zloz_jaja")!.disabled, false);
    assert.equal(FC.canCloseRoundManually(g.spec, g.state), false, "przy budżecie runda kończy się sama");
    assert.equal(FC.endTurnLabel(g.spec, g.state), null, "1 akcja w turze: bez przycisku pasa");
    for (let i = 0; i < 16; i++) click(g, "zloz_jaja");
    assert.equal(g.state.phase, "round_end");
    assert.equal(FC.statusLine(g.spec, g.state, players), "Runda 1/4 · koniec rundy");
    assert.deepEqual(FC.roundVars(g.spec).map((v) => v.id), ["cel_rundy"]);
    const plan = FC.endRoundPlan(g.spec, g.state);
    assert.deepEqual(plan, { askLast: false, question: FC.DEFAULT_END_GAME_QUESTION, pickFirst: false, lastByCount: false });
    g.send(FC.endRoundEvent(false));
    assert.equal(FC.statusLine(g.spec, g.state, players), "Runda 2/4 · Tura: Bob · Pozostało: 7 akcji");
  });
});

describe("flowController: Azul", () => {
  it("koniec rundy: pytanie z flow, wybór 1. gracza, mur na zielono i podłoga na czerwono z minusem", () => {
    const g = session(T.azul);
    assert.equal(FC.statusLine(g.spec, g.state, players), "Przygotowanie gry");
    g.send(FC.startEvent(g.state, "p1"));
    assert.equal(FC.statusLine(g.spec, g.state, players), "Runda 1 · Tura: Bob", "bez liczby rund i bez budżetu");
    click(g, "wez_kafelki");
    const card = FC.lastActionCard(g.spec, g.state, players)!;
    assert.deepEqual(card.quick.map((q) => [q.label, q.tone]), [["+1 kafelek na podłogę", "penalty"], ["Znacznik 1. gracza na podłogę", "penalty"]]);
    g.send(card.quick[1].event);
    assert.equal(g.state.player_vars.p1.podloga, 1, "znacznik trafia na podłogę Boba");
    assert.equal(FC.canCloseRoundManually(g.spec, g.state), true);
    const [wall, floor] = FC.roundVars(g.spec);
    assert.equal(FC.varTone(wall), "main");
    assert.equal(FC.varTone(floor), "penalty");
    const floorCell = FC.varCell(floor, g.state, "p1");
    assert.equal(floorCell.text, "−1");
    assert.equal(FC.varCell(floor, g.state, "p0").text, "0");
    assert.equal(FC.formatVar(wall, 7), "7");
    g.send(FC.adjustEvent(FC.varCell(wall, g.state, "p0"), 1));
    const plan = FC.endRoundPlan(g.spec, g.state);
    assert.deepEqual(plan, { askLast: true, question: "Ktoś ukończył poziomy rząd muru?", pickFirst: true, lastByCount: false });
    g.send(FC.endRoundEvent(false, "p1"));
    assert.equal(FC.statusLine(g.spec, g.state, players), "Runda 2 · Tura: Bob");
    assert.deepEqual(g.state.round_archive.p1.podloga, [1]);
    g.send(FC.endRoundEvent(true));
    assert.equal(g.state.phase, "game_end");
    assert.deepEqual(FC.endRoundEvent(true, "p0"), { type: "END_ROUND", last: true }, "przy końcu gry bez wyboru gracza");
    const vars = FC.correctionVars(g.spec, g.state);
    assert.deepEqual(vars.player.map((v) => v.id), ["pelne_rzedy", "pelne_kolumny", "pelne_kolory"], "na końcu gry bez zmiennych rundowych");
  });

  it("gra bez end_game_question dostaje pytanie domyślne", () => {
    const g = session(T.azul);
    const spec: GameFlowSpec = { ...g.spec, rounds: { ...g.spec.rounds, end_game_question: undefined } };
    assert.equal(FC.endRoundPlan(spec, g.state).question, "Czy to była ostatnia runda?");
  });

  it("max zmiennej wyłącza przycisk +", () => {
    const g = session(T.azul);
    g.send(FC.startEvent(g.state, "p0"));
    const floor = g.spec.variables.find((v) => v.id === "podloga")!;
    g.send({ type: "ADJUST_VAR", varId: "podloga", delta: 7, playerId: "p0" });
    assert.equal(FC.varCell(floor, g.state, "p0").canInc, false);
    assert.equal(FC.varCell(floor, g.state, "p0").canDec, true);
  });
});

describe("flowController: tury jednoczesne", () => {
  it("akcja z wybranym graczem i „Następna tura (wszyscy)”", () => {
    const spec: GameFlowSpec = {
      version: 1,
      variables: [{ id: "x", label: "X", scope: "player", initial: 0 }],
      setup: [],
      rounds: { mode: "fixed_budget", count: 1, budgets_per_round: [2], turn_order: "simultaneous", first_player_rule: "fixed" },
      turn_actions: [{ id: "a", label: "A", action_cost: 1, steps: [], triggers: [] }],
      end_of_round: [],
      end_of_game: [],
    };
    const game: GameManifest = { ...T.azul, meta: { ...T.azul.meta, game_id: "sim" }, flow: spec };
    const g = session(game);
    g.send(FC.startEvent(g.state, "p0"));
    assert.equal(FC.statusLine(g.spec, g.state, players), "Runda 1/1 · Tura 1 · Pozostało: 2 akcje");
    assert.equal(FC.actingPlayer(g.spec, g.state, "p1"), "p1");
    assert.equal(FC.actingPlayer(g.spec, g.state, "zly"), "p0");
    assert.deepEqual(FC.actionButtons(g.spec, g.state, "p1")[0].event, { type: "PERFORM_ACTION", actionId: "a", playerId: "p1" });
    assert.equal(FC.endTurnLabel(g.spec, g.state), "Następna tura (wszyscy)");
  });
});

describe("Asystent → arkusz punktów", () => {
  it("wznowienie: ekran Asystenta w trakcie gry, arkusz po zakończeniu i w trybie „Tylko policz punkty”", () => {
    const g = session(T.azul);
    assert.equal(FC.resumeHref(g.rec), `#/assist/${g.rec.match_id}`);
    g.send(FC.startEvent(g.state, "p0"));
    click(g, "wez_kafelki");
    g.send({ type: "ADJUST_VAR", varId: "punkty_muru", delta: 5, playerId: "p0" });
    g.send(FC.endRoundEvent(true));
    g.send({ type: "ADJUST_VAR", varId: "pelne_rzedy", delta: 1, playerId: "p0" });
    // „Arkusz punktów” przed końcem: wypełnione wiersze, Asystent nadal czeka.
    const mid = M.applyFlowToScoreSheet(g.rec, g.state);
    assert.deepEqual(mid.inputs.p0.rounds, [{ main: 5, penalty: 0 }]);
    assert.equal(FC.resumeHref(mid), `#/assist/${g.rec.match_id}`);
    g.send({ type: "FINISH_GAME" });
    const done = M.applyFlowToScoreSheet(g.rec, g.state);
    assert.equal(FC.resumeHref(done), `#/play/${g.rec.match_id}`);
    assert.equal(M.calculate(done).totals.p0, 5 + 2);
    const plain = M.createMatch(T.azul, [], [], players);
    assert.equal(FC.resumeHref(plain), `#/play/${plain.match_id}`);
  });
});

describe("okna dialogowe", () => {
  it("aplikacja nie używa window.confirm / alert / prompt (zastąpione przez dialog.ts)", () => {
    const dir = new URL("../src/app/", import.meta.url);
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
      const src = readFileSync(new URL(f, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      assert.doesNotMatch(src, /(^|[^.\w])(confirm|alert|prompt)\(/m, f);
    }
  });
});

// ======================= Etap 2.5: kreator „jedna karta naraz” =======================

const wizard = (): FC.WizardUi => ({ step: 0, key: "", answer: null, actionEvent: null, closing: false });
const kinds = (g: ReturnType<typeof session>, ui: FC.WizardUi) => FC.phaseCards(g.spec, g.state, ui).map((c) => c.kind);

describe("kreator: przygotowanie, tura, karta akcji", () => {
  it("Na Skrzydłach: checklista → suma 5 → Kto zaczyna?; „Pomiń przygotowanie” skacze do wyboru gracza", () => {
    const g = session(T.wingspanBase, ["wingspan-exp-oceania"]);
    const ui = wizard();
    FC.syncWizard(ui, g.state);
    assert.deepEqual(kinds(g, ui), ["setup_checklist", "setup_sum", "setup_start"]);
    assert.equal(FC.setupStartIndex(g.spec, g.state), 2);
    ui.step = 9;
    assert.equal(FC.nowView(g.spec, g.state, g.rec.flow_state!.events, ui).card.kind, "setup_start", "indeks przycięty do ostatniej karty");
  });

  it("karta akcji: otwarta po akcji, zamyka ją cofnięcie samej akcji; „Znam zasady” bez szybkich przycisków = 1 kliknięcie", () => {
    const g = session(T.wingspanBase);
    for (const pid of ["p0", "p1"]) g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId: pid });
    g.send(FC.startEvent(g.state, "p0"));
    const ui = wizard();
    FC.syncWizard(ui, g.state);
    assert.equal(FC.nowView(g.spec, g.state, g.rec.flow_state!.events, ui).card.kind, "choose");
    click(g, "zloz_jaja");
    ui.actionEvent = g.rec.flow_state!.events.length - 1;
    assert.equal(FC.nowView(g.spec, g.state, g.rec.flow_state!.events, ui).card.kind, "action");
    assert.equal(FC.actionNextLabel(g.spec, g.state, players), "Następny gracz: Bob →");
    g.send({ type: "ADJUST_VAR", varId: "jaja", delta: 1, playerId: "p0" });
    assert.ok(FC.actionCardOpen(g.state, g.rec.flow_state!.events, ui), "szybki przycisk nie zamyka karty");
    const undone = M.flowDispatch(g.rec, { type: "UNDO" }, g.state); // cofa +1 jajo
    const undone2 = M.flowDispatch(undone.rec, { type: "UNDO" }, undone.result.state); // cofa akcję
    assert.ok(FC.actionCardOpen(undone.result.state, undone.rec.flow_state!.events, ui));
    assert.ok(!FC.actionCardOpen(undone2.result.state, undone2.rec.flow_state!.events, ui), "cofnięta akcja = karta zamknięta");
    assert.equal(FC.opensActionCard(g.spec, "zloz_jaja", false), true, "ma szybkie przyciski");
    const plain = { ...g.spec, turn_actions: g.spec.turn_actions.map((a) => ({ ...a, quick_deltas: undefined })) };
    assert.equal(FC.opensActionCard(plain, "zloz_jaja", false), false);
    assert.equal(FC.opensActionCard(plain, "zloz_jaja", true), true, "tryb nauki zawsze pokazuje kartę");
  });

  it("ostatnia akcja rundy: karta akcji z „Zakończ rundę →”, potem karty końca rundy", () => {
    const g = session(T.wingspanBase);
    for (const pid of ["p0", "p1"]) g.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId: pid });
    g.send(FC.startEvent(g.state, "p0"));
    for (let i = 0; i < 16; i++) click(g, "zdobadz_pozywienie");
    const ui = wizard();
    ui.actionEvent = g.rec.flow_state!.events.length - 1;
    assert.equal(g.state.phase, "round_end");
    assert.equal(FC.nowView(g.spec, g.state, g.rec.flow_state!.events, ui).card.kind, "action");
    assert.equal(FC.actionNextLabel(g.spec, g.state, players), "Zakończ rundę →");
    ui.actionEvent = null;
    FC.syncWizard(ui, g.state);
    assert.deepEqual(kinds(g, ui), ["round_vars", "round_checklist"]);
    assert.equal(FC.roundCloseLabel(g.spec, g.state), "✓ Zamknij rundę");
  });
});

describe("kreator: koniec rundy i gry (Azul)", () => {
  it("wyniki → checklista → pytanie z flow → (po „nie”) Kto zaczyna?; nowa runda wraca do 1. karty", () => {
    const g = session(T.azul);
    g.send(FC.startEvent(g.state, "p0"));
    const ui = wizard();
    FC.syncWizard(ui, g.state);
    assert.deepEqual(kinds(g, ui), ["choose"]);
    ui.closing = true;
    FC.syncWizard(ui, g.state);
    assert.deepEqual(kinds(g, ui), ["round_vars", "round_checklist", "round_question"]);
    ui.step = 2;
    ui.answer = "no";
    assert.deepEqual(kinds(g, ui), ["round_vars", "round_checklist", "round_question", "round_pick"]);
    ui.closing = false;
    g.send(FC.endRoundEvent(false, "p1"));
    FC.syncWizard(ui, g.state);
    assert.deepEqual([ui.step, ui.answer], [0, null]);
    g.send(FC.endRoundEvent(true));
    FC.syncWizard(ui, g.state);
    assert.deepEqual(kinds(g, ui), ["end_vars", "end_checklist"]);
  });

  it("lektor: tura, budżet, przypomnienia po akcji, koniec rundy", () => {
    const w = session(T.wingspanBase);
    for (const pid of ["p0", "p1"]) w.send({ type: "ADJUST_VAR", varId: "karty_start", delta: 5, playerId: pid });
    const before = w.state;
    w.send(FC.startEvent(w.state, "p0"));
    assert.equal(FC.announcement(w.spec, before, w.state, players, { type: "COMPLETE_SETUP" }), "Tura: Ania. Zostało 8 akcji.");
    const prev = w.state;
    const ev = FC.actionButtons(w.spec, w.state, null)[2].event;
    w.send(ev);
    assert.equal(FC.announcement(w.spec, prev, w.state, players, ev), "Brązowe moce od prawej do lewej. Różowe moce innych graczy? Tura: Bob. Zostało 8 akcji.");
    const same = w.state;
    w.send({ type: "ADJUST_VAR", varId: "jaja", delta: 1, playerId: "p0" });
    assert.equal(FC.announcement(w.spec, same, w.state, players, { type: "ADJUST_VAR", varId: "jaja", delta: 1 }), null, "korekta bez komunikatu");
  });
});
