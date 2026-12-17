// Przewodnik Krok po Kroku (Asystent Rozgrywki v2): silnik (guide.ts), sanityzacja
// (sanitizeGuide.ts), model ekranu (guideController.ts) i komendy głosowe (guideVoice.ts), bez DOM.
// Scenariusze z tego pliku powtarza w przeglądarce e2e/guide.playwright.js.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { GameGuideSpec, GuideState } from "../src/engine/index.ts";
import {
  applyGuidePatch,
  completeCurrentStep,
  composeManifest,
  currentStep,
  initGuide,
  jumpToStep,
  repeatRound,
  resolveStep,
  rewindTo,
  sanitizeGuide,
  sanitizeGuidePatch,
  sanitizeGuideState,
  sanitizeManifest,
  sanitizePatch,
  undoLastStep,
} from "../src/engine/index.ts";
import * as GC from "../src/app/guideController.ts";
import { parseGuideCommand } from "../src/app/guideVoice.ts";
import * as M from "../src/app/match.ts";
import { STARTER_PACK_VERSION } from "../src/app/db.ts";
import { applyMerge, gameBundle, parseBundle, planMerge, setAllConflicts } from "../src/share/bundle.ts";
import type { Existing } from "../src/share/bundle.ts";
import { buildGenerateBody } from "../src/ai/gemini.ts";
import { azulGuide, wingspanGuide } from "../src/games/guides.ts";
import * as T from "../src/games/templates.ts";

const players = [{ id: "p0", name: "Ania" }, { id: "p1", name: "Bob" }];

function deepFreeze<T>(x: T): T {
  if (x && typeof x === "object") {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}

const wingspanOceania = () => composeManifest(T.wingspanBase, [T.wingspanOceania]).guide!;
const titleOf = (spec: GameGuideSpec, s: GuideState) => resolveStep(currentStep(spec, s), s.roundCounter).title;

describe("guide.ts: przejścia przewodnika", () => {
  it("Na Skrzydłach: cała gra ZALICZONE → ZALICZONE, 13 kroków, koniec = Arkusz Punktów", () => {
    const spec = deepFreeze(wingspanGuide);
    let s = deepFreeze(initGuide(spec));
    assert.deepEqual(s, { currentStepId: "rozdanie", completedStepIds: [], roundCounter: 1, completedRounds: [] });
    const seen: string[] = [];
    for (let i = 0; i < spec.steps.length - 1; i++) {
      seen.push(s.currentStepId);
      const r = completeCurrentStep(spec, s);
      assert.equal(r.finished, false);
      s = deepFreeze(r.state);
    }
    assert.equal(s.currentStepId, "koniec_gry");
    assert.deepEqual(seen, ["rozdanie", "wybor_startowy", "bonus", "plansza_wspolna", "pierwszy_gracz", "runda_1", "koniec_rundy_1", "runda_2", "koniec_rundy_2", "runda_3", "koniec_rundy_3", "runda_4"]);
    const end = completeCurrentStep(spec, s);
    assert.equal(end.finished, true);
    assert.equal(end.state.finished, true);
    assert.equal(end.state.completedStepIds.length, 13);
    // Kolejne „zaliczone” po końcu nic nie zmienia; Cofnij wraca do ostatniego kroku.
    assert.equal(completeCurrentStep(spec, end.state).state, end.state);
    const back = undoLastStep(spec, end.state);
    assert.equal(back.currentStepId, "koniec_gry");
    assert.equal(back.finished, undefined);
    assert.equal(back.completedStepIds.length, 12);
  });

  it("Cofnij, skok i cofnięcie do punktu nie mutują stanu i nie gubią dziennika", () => {
    const spec = wingspanGuide;
    let s = initGuide(spec);
    assert.equal(undoLastStep(spec, s), s, "pusty dziennik: bez zmian");
    s = completeCurrentStep(spec, s).state;
    s = completeCurrentStep(spec, s).state;
    const frozen = deepFreeze(s);
    assert.equal(undoLastStep(spec, frozen).currentStepId, "wybor_startowy");
    // Skok do przodu: dziennik bez zmian, Cofnij wraca do ostatnio zaliczonego kroku.
    const jumped = jumpToStep(spec, frozen, "runda_3");
    assert.equal(jumped.currentStepId, "runda_3");
    assert.deepEqual(jumped.completedStepIds, ["rozdanie", "wybor_startowy"]);
    assert.equal(jumpToStep(spec, frozen, "nie-ma"), frozen);
    const afterJump = completeCurrentStep(spec, jumped).state;
    assert.equal(afterJump.currentStepId, "koniec_rundy_3");
    assert.equal(undoLastStep(spec, afterJump).currentStepId, "runda_3");
    // Historia: cofnięcie do pierwszego wpisu.
    const rewound = rewindTo(spec, afterJump, 0);
    assert.deepEqual(rewound, { currentStepId: "rozdanie", completedStepIds: [], roundCounter: 1, completedRounds: [] });
    assert.equal(rewindTo(spec, afterJump, 99), afterJump);
  });

  it("Azul: pętla rund (Nie — następna runda) podbija numer rundy, Cofnij go przywraca", () => {
    const spec = deepFreeze(azulGuide);
    let s = initGuide(spec);
    for (let i = 0; i < 3; i++) s = completeCurrentStep(spec, s).state;
    assert.equal(s.currentStepId, "dobieranie");
    assert.equal(titleOf(spec, s), "Faza 1 — Dobieranie kafelków (Runda 1)");
    s = completeCurrentStep(spec, s).state;
    s = completeCurrentStep(spec, s).state;
    assert.equal(s.currentStepId, "sprawdzenie_konca");
    const r2 = deepFreeze(repeatRound(spec, s));
    assert.equal(r2.currentStepId, "dobieranie");
    assert.equal(r2.roundCounter, 2);
    assert.equal(titleOf(spec, r2), "Faza 1 — Dobieranie kafelków (Runda 2)");
    assert.equal(resolveStep(currentStep(spec, r2), r2.roundCounter).phaseLabel, "RUNDA 2");
    const back = undoLastStep(spec, r2);
    assert.equal(back.currentStepId, "sprawdzenie_konca");
    assert.equal(back.roundCounter, 1);
    // Runda 2 → koniec gry („Tak”).
    let t = r2;
    t = completeCurrentStep(spec, t).state;
    t = completeCurrentStep(spec, t).state;
    const end = completeCurrentStep(spec, t);
    assert.equal(end.finished, true);
    assert.deepEqual(end.state.completedRounds, [1, 1, 1, 1, 1, 1, 2, 2, 2]);
    assert.equal(rewindTo(spec, end.state, 6).roundCounter, 2);
  });

  it("repeatRound bez pętli w bieżącym kroku nic nie zmienia", () => {
    const s = initGuide(wingspanGuide);
    assert.equal(repeatRound(wingspanGuide, s), s);
  });
});

describe("sanitizeGuide.ts", () => {
  it("przewodniki z pakietu są w formie kanonicznej (idempotencja) i trafiają do manifestów", () => {
    for (const g of [wingspanGuide, azulGuide]) {
      const w: string[] = [];
      assert.deepEqual(sanitizeGuide(g, w), g);
      assert.deepEqual(w, []);
    }
    assert.deepEqual(sanitizeManifest(T.wingspanBase).manifest.guide, wingspanGuide);
    assert.deepEqual(sanitizePatch(T.wingspanOceania, T.wingspanBase).patch, T.wingspanOceania);
    assert.equal(STARTER_PACK_VERSION, 6);
  });

  it("naprawia dane z AI / pliku: typy, brakujące pola, złą pętlę, za dużo punktów", () => {
    const w: string[] = [];
    const g = sanitizeGuide(
      {
        steps: [
          { id: "Start Gry", title: "  Start  ", kind: "dziwny", description: 5 },
          { title: "" },
          "śmieć",
          { id: "start_gry", title: "Tura", kind: "turn", repeatLoopTargetId: "brak", repeatLabel: "x", actions: [{ title: "A", steps: ["1", "2", "3", "4", "5"] }, { steps: [] }] },
        ],
      },
      w,
    )!;
    assert.deepEqual(g.steps.map((s) => s.id), ["start_gry", "start_gry_2"]);
    assert.equal(g.steps[0].kind, "setup");
    assert.equal(g.steps[0].phaseLabel, "PRZYGOTOWANIE");
    assert.equal(g.steps[0].title, "Start");
    assert.equal(g.steps[0].description, "");
    assert.equal(g.steps[1].repeatLoopTargetId, undefined);
    assert.equal(g.steps[1].repeatLabel, undefined);
    assert.equal(g.steps[1].actions!.length, 1);
    assert.equal(g.steps[1].actions![0].steps.length, 4);
    assert.ok(w.some((x) => /nieistniejący krok/.test(x)));
    assert.ok(w.some((x) => /przycięto do 4/.test(x)));
    assert.equal(sanitizeGuide({ steps: [] }), undefined);
    assert.equal(sanitizeGuide("x"), undefined);
    assert.deepEqual(sanitizeGuide(g), g, "idempotencja");
  });

  it("nakładka Oceania dopisuje nektar do szczegółów przygotowania, tury, końca rundy i gry", () => {
    const g = wingspanOceania();
    const details = (id: string) => g.steps.find((s) => s.id === id)!.details ?? [];
    assert.ok(details("rozdanie").some((d) => /Oceania: każdy gracz dostaje dodatkowo 1 żeton nektaru/.test(d)));
    for (const r of [1, 2, 3]) assert.ok(details(`koniec_rundy_${r}`).some((d) => /niewydany nektar/.test(d)), `koniec rundy ${r}`);
    for (const r of [1, 2, 3, 4]) assert.ok(details(`runda_${r}`).some((d) => /nektar/.test(d)), `runda ${r}`);
    assert.ok(details("koniec_gry").some((d) => /nektar/.test(d)));
    assert.ok(!details("bonus").some((d) => /nektar/.test(d)));
    assert.ok(!(wingspanGuide.steps[0].details ?? []).some((d) => /Oceania/.test(d)), "oryginał nietknięty");
  });

  it("dopisek bez kroku / bez przewodnika jest pomijany (nie blokuje startu gry)", () => {
    const w: string[] = [];
    const p = sanitizeGuidePatch({ extend_steps: [{ step_id: "nie_ma", details: ["x"] }, { details: ["bez celu"] }, { step_id: "rozdanie", details: [] }] }, w)!;
    assert.deepEqual(p, { extend_steps: [{ step_id: "nie_ma", details: ["x"] }] });
    assert.equal(w.length, 2);
    assert.deepEqual(applyGuidePatch(wingspanGuide, p), wingspanGuide);
    assert.equal(applyGuidePatch(undefined, p), undefined);
    const sp = sanitizePatch({ patch_id: "x", target_game_id: "wingspan-base", title: "X", operations: { guide: p } }, T.wingspanBase);
    assert.ok(sp.composed);
    assert.ok(sp.warnings.some((x) => /nie pasuje do gry bazowej/.test(x)));
    const noGuide = { ...T.wingspanBase, guide: undefined };
    assert.equal(composeManifest(noGuide, [T.wingspanOceania]).guide, undefined);
  });

  it("sanitizeGuideState: zapis z IndexedDB / kopii dopasowany do kroków partii", () => {
    assert.deepEqual(sanitizeGuideState(azulGuide, null), initGuide(azulGuide));
    assert.deepEqual(sanitizeGuideState(azulGuide, { currentStepId: "nie_ma" }), initGuide(azulGuide));
    assert.deepEqual(sanitizeGuideState(azulGuide, { currentStepId: "plansze", completedStepIds: ["warsztaty", "obcy", 7], roundCounter: 0 }), {
      currentStepId: "plansze",
      completedStepIds: ["warsztaty"],
      roundCounter: 1,
      completedRounds: [1],
    });
    const done = { currentStepId: "sprawdzenie_konca", completedStepIds: ["dobieranie"], completedRounds: [3], roundCounter: 3, finished: true };
    assert.deepEqual(sanitizeGuideState(azulGuide, done), done);
  });
});

describe("guideController.ts: model ekranu", () => {
  const session = (game = T.wingspanBase, patchIds: string[] = []) => {
    let rec = M.createMatch(game, patchIds, M.patchesFor(game.meta.game_id, T.STARTER_PATCHES), players, new Date("2026-12-17T18:00:00Z"), { guide: true });
    const spec = rec.manifest_snapshot.guide!;
    const cmd = (c: GC.GuideCommand) => {
      const r = GC.applyGuideCommand(spec, M.guideStateOf(rec)!, c);
      if (r.changed) rec = M.setGuideState(rec, r.state);
      return r;
    };
    return { spec, cmd, get rec() { return rec; }, get state() { return M.guideStateOf(rec)!; } };
  };

  it("start partii w trybie Przewodnika: zero liczników graczy, brak flow_state", () => {
    const g = session(T.wingspanBase, ["wingspan-exp-oceania"]);
    assert.ok(M.hasGuide(g.rec));
    assert.equal(g.rec.flow_state, undefined);
    assert.ok(!M.hasAssistant(g.rec));
    assert.deepEqual(g.rec.inputs, { p0: {}, p1: {} });
    assert.ok(g.spec.steps[0].details!.some((d) => /Oceania/.test(d)), "snapshot zawiera dopiski nakładki");
    assert.equal(GC.guideResumeHref(g.rec), `#/guide/${g.rec.match_id}`);
    // Tryb „Tylko policz punkty”: bez przewodnika.
    const plain = M.createMatch(T.wingspanBase, [], [], players);
    assert.ok(!M.hasGuide(plain));
    assert.equal(GC.guideResumeHref(plain), `#/play/${plain.match_id}`);
  });

  it("odznaka, przyciski i sekcje Ukończone / DALEJ przez całe Na Skrzydłach", () => {
    const g = session();
    assert.equal(GC.badge(g.spec, g.state), "★ TERAZ · KROK 1 z 13 · PRZYGOTOWANIE");
    assert.deepEqual(GC.doneButtons(g.spec, g.state).map((b) => b.label), ["✔ ZALICZONE — DALEJ"]);
    assert.equal(GC.completedView(g.spec, g.state).last, null);
    assert.equal(GC.upcoming(g.spec, g.state).length, 12);
    assert.equal(GC.upcoming(g.spec, g.state)[2].title, "Plansza wspólna i karmnik");
    for (let i = 0; i < 5; i++) g.cmd({ type: "complete" });
    assert.equal(GC.badge(g.spec, g.state), "★ TERAZ · KROK 6 z 13 · RUNDA 1 z 4");
    assert.deepEqual(GC.doneButtons(g.spec, g.state).map((b) => b.label), ["✔ ZALICZONE — KONIEC RUNDY 1"]);
    const turn = currentStep(g.spec, g.state);
    assert.deepEqual(turn.actions!.map((a) => `${a.icon} ${a.title}`), ["🐦 Zagraj ptaka", "🍒 Zdobądź pożywienie", "🥚 Złóż jaja", "🃏 Dobierz karty"]);
    const cv = GC.completedView(g.spec, g.state);
    assert.equal(cv.last!.title, "Pierwszy gracz");
    assert.equal(cv.last!.number, 5);
    assert.equal(cv.older.length, 4);
    assert.equal(cv.older[0].title, "Plansza wspólna i karmnik", "starsze: najnowsze na górze");
    assert.equal(GC.stepsWord(cv.older.length), "4 kroki");
    for (let i = 0; i < 7; i++) g.cmd({ type: "complete" });
    assert.equal(g.state.currentStepId, "koniec_gry");
    assert.deepEqual(GC.doneButtons(g.spec, g.state).map((b) => [b.label, b.intent]), [["🏁 PRZEJDŹ DO ARKUSZA PUNKTÓW", "finish"]]);
    const r = g.cmd({ type: "complete" });
    assert.equal(r.toSheet, true);
    assert.equal(GC.guideResumeHref(g.rec), `#/play/${g.rec.match_id}`, "po końcu wznawiamy w arkuszu");
    g.cmd({ type: "undo" });
    assert.equal(GC.guideResumeHref(g.rec), `#/guide/${g.rec.match_id}`);
  });

  it("Azul: dwa przyciski w kroku sprawdzenia końca gry", () => {
    const g = session(T.azul);
    for (let i = 0; i < 5; i++) g.cmd({ type: "complete" });
    const btns = GC.doneButtons(g.spec, g.state);
    assert.deepEqual(btns.map((b) => [b.label, b.command.type, b.intent]), [
      ["✔ Nie — następna runda", "repeat", "repeat"],
      ["🏁 Tak — przejdź do Arkusza Punktów", "complete", "finish"],
    ]);
    assert.equal(GC.badge(g.spec, g.state), "★ TERAZ · KROK 6 z 6 · KONIEC RUNDY 1");
    g.cmd(btns[0].command);
    assert.equal(GC.badge(g.spec, g.state), "★ TERAZ · KROK 4 z 6 · RUNDA 2");
    assert.deepEqual(GC.doneButtons(g.spec, g.state).map((b) => b.label), ["✔ ZALICZONE — UKŁADANIE MURU"]);
    const hist = GC.logEntries(g.spec, g.state);
    assert.equal(hist.at(-1)!.phaseLabel, "KONIEC RUNDY 1");
    assert.equal(GC.rulesMap(g.spec, g.state).filter((e) => e.current).map((e) => e.stepId).join(), "dobieranie");
    assert.equal(g.cmd({ type: "jump", stepId: "sprawdzenie_konca" }).toSheet, false);
    assert.equal(g.cmd({ type: "complete" }).toSheet, true);
    assert.equal(g.cmd({ type: "reset" }).state.currentStepId, "warsztaty");
  });

  it("ściągawka tury, lektor i pytanie do AI z kontekstem", () => {
    assert.deepEqual(GC.turnCheatSheet(wingspanGuide).map((a) => a.id), ["zagraj_ptaka", "zdobadz_pozywienie", "zloz_jaja", "dobierz_karty"]);
    const step = wingspanGuide.steps[1];
    const speech = GC.stepSpeech(step);
    assert.match(speech, /^Wybór 5 rzeczy \(ptaki \+ pożywienie\)\. Każdy gracz/);
    assert.match(speech, /Przykład: Możesz zatrzymać/);
    const prompt = GC.aiQuestionPrompt({ gameTitle: "Na Skrzydłach", patchTitles: ["Dodatek: Oceania"], step, question: "Czy mogę użyć nektaru jako dowolnego jedzenia?", hasPhoto: true });
    assert.match(prompt, /„Na Skrzydłach” \(dodatki i warianty: Dodatek: Oceania\)/);
    assert.match(prompt, /PRZYGOTOWANIE — Wybór 5 rzeczy/);
    assert.match(prompt, /zdjęcie karty/);
    assert.match(prompt, /Pytanie: Czy mogę użyć nektaru/);
    // Gemini: odpowiedź tekstowa (bez wymuszania JSON), konfiguratory gier bez zmian.
    assert.equal((buildGenerateBody({ prompt, responseFormat: "text" }).generationConfig as any).responseMimeType, undefined);
    assert.equal((buildGenerateBody({ prompt }).generationConfig as any).responseMimeType, "application/json");
  });
});

describe("guideVoice.ts: komendy głosowe", () => {
  const turn = wingspanGuide.steps.find((s) => s.id === "runda_1")!;
  const ctx = { actions: turn.actions!, loop: false };
  const cmd = (t: string, c = ctx) => parseGuideCommand(t, c);
  it("nawigacja: zaliczone / dalej / gotowe / następny, cofnij / wstecz, czytaj, szczegóły, arkusz", () => {
    for (const t of ["zaliczone", "Dalej", "gotowe", "następny", "ok dalej"]) assert.deepEqual(cmd(t), { kind: "next" }, t);
    for (const t of ["cofnij", "wstecz", "Cofnij krok"]) assert.deepEqual(cmd(t), { kind: "undo" }, t);
    assert.deepEqual(cmd("czytaj"), { kind: "read" });
    assert.deepEqual(cmd("przeczytaj kartę"), { kind: "read" });
    for (const t of ["szczegóły", "pokaż dodatki"]) assert.deepEqual(cmd(t), { kind: "details" }, t);
    for (const t of ["arkusz", "punkty", "arkusz punktów"]) assert.deepEqual(cmd(t), { kind: "sheet" }, t);
  });
  it("kafelki akcji po nazwie i synonimach", () => {
    const a = (t: string) => cmd(t);
    assert.deepEqual(a("ptak"), { kind: "action", actionId: "zagraj_ptaka" });
    assert.deepEqual(a("zagraj ptaka"), { kind: "action", actionId: "zagraj_ptaka" });
    assert.deepEqual(a("jedzenie"), { kind: "action", actionId: "zdobadz_pozywienie" });
    assert.deepEqual(a("pożywienie"), { kind: "action", actionId: "zdobadz_pozywienie" });
    assert.deepEqual(a("jaja"), { kind: "action", actionId: "zloz_jaja" });
    assert.deepEqual(a("jajo"), { kind: "action", actionId: "zloz_jaja" });
    assert.deepEqual(a("karty"), { kind: "action", actionId: "dobierz_karty" });
    assert.equal(cmd("ptak", { actions: [], loop: false }).kind, "error", "bez kafelków na karcie");
  });
  it("pętla rund (Azul): nie → następna runda, tak → koniec gry; samo „dalej” podpowiada", () => {
    const loop = { actions: [], loop: true };
    assert.deepEqual(cmd("nie", loop), { kind: "repeat" });
    assert.deepEqual(cmd("następna runda", loop), { kind: "repeat" });
    assert.deepEqual(cmd("tak", loop), { kind: "next" });
    assert.deepEqual(cmd("koniec gry", loop), { kind: "next" });
    assert.equal(cmd("dalej", loop).kind, "error");
    assert.deepEqual(cmd("cofnij", loop), { kind: "undo" });
  });
  it("nierozpoznana fraza: podpowiedź bez akcji", () => {
    const r = cmd("banan");
    assert.equal(r.kind, "error");
    assert.match((r as { reason: string }).reason, /zaliczone/);
    assert.equal(cmd("   ").kind, "error");
  });
});

describe("Przewodnik: udostępnianie i warstwy", () => {
  it("link/QR bez przewodnika; import „Tylko punktacja” zachowuje lokalny przewodnik; plik .json go niesie", () => {
    const patches = M.patchesFor("wingspan-base", T.STARTER_PATCHES);
    const lean = gameBundle(T.wingspanBase, patches, new Date(), { scoreOnly: true });
    assert.equal(lean.games[0].guide, undefined);
    assert.ok(lean.patches.every((p) => !p.operations.guide));
    const full = gameBundle(T.wingspanBase, patches);
    assert.deepEqual(full.games[0].guide, wingspanGuide);
    const ex: Existing = { games: [T.wingspanBase], patches, matches: [], players: [] };
    const edited = parseBundle(JSON.parse(JSON.stringify({ ...lean, games: [{ ...lean.games[0], meta: { ...lean.games[0].meta, title: "Skrzydła" } }] }))).bundle;
    const res = applyMerge(edited, setAllConflicts(planMerge(edited, ex), "overwrite"), ex);
    assert.deepEqual(res.games[0].guide, wingspanGuide);
    assert.ok(planMerge(parseBundle(lean).bundle, ex).every((i) => i.status === "identical"));
  });

  it("kopia zapasowa: guide_state partii przechodzi, uszkodzony jest pomijany z ostrzeżeniem", () => {
    const rec = M.createMatch(T.azul, [], [], players, new Date(), { guide: true });
    const ok = parseBundle(JSON.parse(JSON.stringify({ format: "kalkulator-punktow", version: 1, kind: "backup", games: [], patches: [], matches: [rec] })));
    assert.deepEqual((ok.bundle.matches![0] as M.MatchRecord).guide_state, rec.guide_state);
    const bad = parseBundle(JSON.parse(JSON.stringify({ format: "kalkulator-punktow", version: 1, kind: "backup", games: [], patches: [], matches: [{ ...rec, guide_state: { x: 1 } }] })));
    assert.equal((bad.bundle.matches![0] as M.MatchRecord).guide_state, undefined);
    assert.ok(bad.warnings.some((w) => /Przewodnika/.test(w)));
  });

  it("silnik przewodnika bez DOM i Node; stary silnik flow.ts nie zna przewodnika", () => {
    for (const f of ["guide.ts", "guideTypes.ts", "sanitizeGuide.ts"]) {
      const src = readFileSync(new URL(`../src/engine/${f}`, import.meta.url), "utf8");
      assert.doesNotMatch(src, /\b(window|document|localStorage|indexedDB|process|require)\b|from "node:/, f);
    }
    assert.doesNotMatch(readFileSync(new URL("../src/engine/flow.ts", import.meta.url), "utf8"), /guide/i);
  });
});
