import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeStats } from "../src/app/stats.ts";
import { applyVoice, normalize, parseVoice, tokenize, wordSim } from "../src/app/voice.ts";
import type { VoiceContext } from "../src/app/voice.ts";
import { podiumFileName, podiumModel } from "../src/app/podium.ts";
import * as M from "../src/app/match.ts";
import * as T from "../src/games/templates.ts";

// ---------- statystyki ----------

function played(game: typeof T.azul, scores: Record<string, number>, rowId: string, date: string, patches: string[] = []): M.MatchRecord {
  const names = Object.keys(scores);
  let m = M.createMatch(game, patches, M.patchesFor(game.meta.game_id, T.STARTER_PATCHES), names.map((n, i) => ({ id: `p${i}`, name: n })), new Date(`${date}T18:00:00Z`));
  names.forEach((n, i) => (m = M.setInput(m, `p${i}`, rowId, scores[n])));
  return M.finishMatch(m);
}

describe("statystyki historii", () => {
  // Wsiąść do Pociągu: wiersz tickets_done (lista) → wynik = suma; Na Skrzydłach: jaja 1:1.
  const history = [
    played(T.ticketToRide, { Ala: [20], Bob: [10] } as any, "tickets_done", "2026-01-01"),
    played(T.ticketToRide, { Ala: [5], Bob: [30], Cyd: [30] } as any, "tickets_done", "2026-01-08"),
    played(T.wingspanBase, { ala: 40, Cyd: 35 }, "eggs", "2026-02-01"),
    played(T.cascadia, { Ala: 0 }, "bear", "2026-02-02", ["cascadia-solo"]).players.length ? played(T.cascadia, { Ala: 77 } as any, "bear", "2026-02-02", ["cascadia-solo"]) : (null as any),
    M.setInput(M.createMatch(T.azul, [], [], [{ id: "p0", name: "Ala" }, { id: "p1", name: "Bob" }]), "p0", "complete_rows", 9), // aktywna: pomijana
  ];
  it("liczy tylko zakończone partie; zwycięstwa, remisy o 1. miejsce, średnie i rekordy", () => {
    const s = computeStats(history);
    assert.equal(s.matches, 4);
    const ala = s.players.find((p) => p.name === "Ala")!;
    // Ala: 20 (wygrana), 5, 40 (wygrana, jako „ala”), 77 solo → 4 partie, 3 z ludźmi, 2 wygrane
    assert.deepEqual([ala.played, ala.played_multi, ala.wins, ala.win_rate, ala.avg, ala.best], [4, 3, 2, 66.7, 35.5, 77]);
    const bob = s.players.find((p) => p.name === "Bob")!;
    const cyd = s.players.find((p) => p.name === "Cyd")!;
    assert.deepEqual([bob.wins, cyd.wins], [1, 1], "remis o 1. miejsce: zwycięstwo dla obu");
    assert.equal(s.players[0].name, "Ala", "sortowanie po liczbie zwycięstw");
    const ttr = s.games.find((g) => g.game_id === "ticket-to-ride")!;
    assert.equal(ttr.played, 2);
    assert.deepEqual(ttr.record, { score: 30, player: "Bob", date: "2026-01-08", match_id: history[1].match_id });
    assert.equal(ttr.avg_winner, 25);
    assert.equal(s.top_scores[0].score, 77);
    assert.deepEqual(s.all_players, ["Ala", "Bob", "Cyd"]);
    assert.equal(s.all_games.length, 3);
  });
  it("filtr po grze i po graczu (bez rozróżniania wielkości liter)", () => {
    const byGame = computeStats(history, { game_id: "ticket-to-ride" });
    assert.equal(byGame.matches, 2);
    assert.deepEqual(byGame.players.map((p) => p.name).sort(), ["Ala", "Bob", "Cyd"]);
    const byPlayer = computeStats(history, { player: "CYD" });
    assert.equal(byPlayer.matches, 2);
    assert.deepEqual(byPlayer.players.map((p) => p.name), ["Cyd"]);
    assert.ok(byPlayer.top_scores.every((t) => t.player === "Cyd"));
    assert.equal(byPlayer.all_games.length, 3, "listy filtrów zawsze z całej historii");
    const none = computeStats(history, { game_id: "azul" });
    assert.deepEqual([none.matches, none.players.length, none.top_scores.length], [0, 0, 0]);
  });
  it("pusta historia", () => {
    const s = computeStats([]);
    assert.deepEqual([s.matches, s.players.length, s.games.length], [0, 0, 0]);
  });
});

// ---------- dyktowanie ----------

describe("parser głosowy", () => {
  const ctx: VoiceContext = {
    players: [{ id: "a", name: "Ania" }, { id: "b", name: "Bartek" }, { id: "c", name: "Łucja" }],
    rows: T.wingspanBase.rows.map((r) => ({ id: r.id, label: r.label })).concat(T.ticketToRide.rows.map((r) => ({ id: r.id, label: r.label }))),
    currentRowId: "birds",
  };
  const cmd = (text: string, extra: Partial<VoiceContext> = {}) => parseVoice(text, { ...ctx, ...extra });

  it("liczby słownie", () => {
    const n = (s: string) => tokenize(s).filter((t) => t.num !== undefined).map((t) => t.num);
    assert.deepEqual(n("czternaście"), [14]);
    assert.deepEqual(n("trzydzieści osiem"), [38]);
    assert.deepEqual(n("sto dwa"), [102]);
    assert.deepEqual(n("dwieście czterdzieści pięć"), [245]);
    assert.deepEqual(n("minus trzy"), [-3]);
    assert.deepEqual(n("minus 12"), [-12]);
    assert.deepEqual(n("zero"), [0]);
    assert.deepEqual(n("dwadzieścia"), [20]);
  });
  it("„Ania 14”: gracz + liczba w bieżącej kategorii", () => {
    assert.deepEqual(cmd("Ania 14"), { ok: true, cmd: { playerId: "a", rowId: "birds", value: 14 } });
  });
  it("„ptaki 38”: kategoria + liczba dla gracza z otwartego panelu", () => {
    assert.deepEqual(cmd("Ptaki 38", { currentPlayerId: "b", currentRowId: "eggs" }), { ok: true, cmd: { playerId: "b", rowId: "birds", value: 38 } });
  });
  it("pełne zdanie z odmianą, słownie i bez polskich znaków", () => {
    assert.deepEqual(cmd("dla Ani jaja dwanaście"), { ok: true, cmd: { playerId: "a", rowId: "eggs", value: 12 } });
    assert.deepEqual(cmd("lucja karty bonusowe siedem"), { ok: true, cmd: { playerId: "c", rowId: "bonus_cards", value: 7 } });
    assert.deepEqual(cmd("Bartka karty podłożone 5"), { ok: true, cmd: { playerId: "b", rowId: "tucked_cards", value: 5 } });
  });
  it("tak / nie dla premii", () => {
    assert.deepEqual(cmd("Bartek najdłuższa trasa tak"), { ok: true, cmd: { playerId: "b", rowId: "longest_route", value: true } });
    assert.deepEqual(cmd("Ania najdłuższa trasa nie"), { ok: true, cmd: { playerId: "a", rowId: "longest_route", value: false } });
  });
  it("błędy: brak gracza, brak liczby, brak kategorii", () => {
    assert.equal(cmd("czterdzieści").ok, false);
    assert.match((cmd("czterdzieści") as any).reason, /imię/);
    assert.match((cmd("Ania ptaki") as any).reason, /liczby/);
    assert.match((cmd("Ania 5", { currentRowId: undefined }) as any).reason, /kategori/);
    assert.equal(cmd("").ok, false);
  });
  it("niejednoznaczne imiona", () => {
    const r = parseVoice("Ola 5", { ...ctx, players: [{ id: "x", name: "Ola" }, { id: "y", name: "Ola" }] });
    assert.equal(r.ok, false);
  });
  it("podobieństwo słów i normalizacja", () => {
    assert.equal(normalize("Łucja ŻÓŁW!"), "lucja zolw");
    assert.ok(wordSim("ani", "ania") >= 0.7);
    assert.ok(wordSim("ptakach", "ptaki") >= 0.7);
    assert.equal(wordSim("bob", "ania"), 0);
  });
  it("zastosowanie do modułów: lista dopisuje, liczba ustawia, rundy odmawia", () => {
    const [birds, , rounds, eggs] = T.wingspanBase.rows;
    assert.deepEqual(applyVoice(birds, [4, 7], 3), { ok: true, value: [4, 7, 3], preview: "4 + 7 + 3" });
    assert.deepEqual(applyVoice(eggs, 2, 9), { ok: true, value: 9, preview: "= 9" });
    assert.equal(applyVoice(rounds, [], 3).ok, false);
    assert.equal(applyVoice(birds, [], -2).ok, false, "bez allow_negative");
    assert.deepEqual(applyVoice(T.sevenWonders.rows[0], [], -2), { ok: true, value: [-2], preview: "-2" });
    assert.deepEqual(applyVoice(T.ticketToRide.rows[0], [6], 4), { ok: true, value: [6, 4], preview: "+ 4" });
    assert.deepEqual(applyVoice(T.ticketToRide.rows[3], undefined, true), { ok: true, value: true, preview: "Tak" });
    assert.equal(applyVoice(T.sevenWonders.rows[6], {}, 3).ok, false, "zestaw symboli");
    assert.deepEqual(applyVoice({ module: "direct_sum", params: { input_mode: "single" } }, 5, 8), { ok: true, value: 8, preview: "= 8" });
  });
});

// ---------- karta podium ----------

describe("karta podium (model)", () => {
  it("podium, pozostali gracze, data po polsku i nakładki", () => {
    const m = played(T.ticketToRide, { Ala: [20], Bob: [10], Cyd: [5], Dan: [1] } as any, "tickets_done", "2026-12-16");
    const model = podiumModel(m, M.calculate(m));
    assert.equal(model.title, "Wsiąść do Pociągu");
    assert.match(model.subtitle, /16 grudnia 2026/);
    assert.deepEqual(model.places.map((p) => [p.place, p.name, p.total]), [[1, "Ala", 20], [2, "Bob", 10], [3, "Cyd", 5]]);
    assert.deepEqual(model.others.map((p) => p.name), ["Dan"]);
    assert.equal(model.shared_win, false);
    assert.equal(model.solo, null);
    assert.equal(podiumFileName(m), "podium-ticket-to-ride-2026-12-16.png");
  });
  it("wspólne zwycięstwo i ranga solo z rekordem", () => {
    const tie = played(T.ticketToRide, { Ala: [9], Bob: [9] } as any, "tickets_done", "2026-12-16");
    assert.equal(podiumModel(tie, M.calculate(tie)).shared_win, true);
    const solo = played(T.cascadia, { Ala: 85 }, "bear", "2026-12-16", ["cascadia-solo"]);
    const res = M.calculateWithHistory(solo, [played(T.cascadia, { Ala: 70 }, "bear", "2026-12-01", ["cascadia-solo"])]);
    const model = podiumModel(solo, res);
    assert.equal(model.solo, "Ranga: 80+ pkt · nowy rekord (poprzedni 70)");
    assert.ok(model.subtitle.includes("Tryb solo"));
  });
});
