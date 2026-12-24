// Przewodnik: spójność danych gry i logika tur.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GUIDES, runedarGuide as R } from "../src/games/guides.ts";
import { advance, back, currentPlayer, currentStep, restoreGuide, setCount, setEnd, startGuide } from "../src/app/guide.ts";
import type { GuideState } from "../src/app/guide.ts";
import { parseRoute } from "../src/app/main.ts";
import { installFakeIndexedDB } from "./fake-idb.ts";
import { Db } from "../src/app/db.ts";

const walk = (s: GuideState, ...path: string[]) =>
  path.reduce((st, go) => {
    assert.ok(currentStep(R, st).options.some((o) => o.go === go), `z ${st.pos.step} nie ma przejścia do ${go}`);
    return advance(R, st, go);
  }, s);
const inGame = (...names: string[]) => advance(R, startGuide(R, names, 8), R.turnStart);

describe("Przewodnik", () => {
  for (const g of GUIDES) {
    for (const count of [1, 2]) {
      it(`${g.id}, ${count === 1 ? "solo" : "kilka osób"}: każdy przycisk dokądś prowadzi, z każdego kroku da się skończyć turę`, () => {
        const base = startGuide(g, Array(count).fill(""), g.difficulty.initial);
        const next = (step: string) => currentStep(g, { ...base, pos: { turn: 0, step } }).options.map((o) => o.go);
        const reach = (from: string) => {
          const seen = new Set([from]);
          for (const id of seen) for (const go of id === "next" ? [] : next(id)) seen.add(go);
          return seen;
        };
        const all = reach(g.setupStart);
        for (const id of all) {
          assert.ok(id === "next" || g.steps[id], `brak kroku ${id}`);
          assert.ok(reach(id).has("next"), `ślepy zaułek: ${id}`);
          if (id !== "next") assert.doesNotMatch(JSON.stringify(currentStep(g, { ...base, pos: { turn: 0, step: id } })), /[{]gr/);
        }
        const unused = Object.keys(g.steps).filter((id) => !all.has(id));
        assert.deepEqual(unused, count === 1 ? [] : ["raise"]);
        for (const s of Object.values(g.steps)) if (s.stage) assert.ok(g.stages.some((x) => x.id === s.stage));
      });
    }
  }

  it("tura: machiny → orki (dwie karty) → krasnoludy → dobranie → następny gracz", () => {
    let s = inGame("Ania", "Bartek");
    assert.equal(currentPlayer(s), "Ania");
    s = walk(s, "tower", "machines", "catapult", "machines", "orcs", "siege", "siege_orcs", "arrow", "march", "orcs_again", "siege", "siege_tower", "siege_tower_now", "arrow", "orcs_again", "dwarves", "tunnel", "dwarves", "refill", "upgrades", "draw", "next");
    assert.equal(currentPlayer(s), "Bartek");
    assert.equal(s.pos.step, "machines");
    s = back(s);
    assert.equal(currentPlayer(s), "Ania");
    assert.equal(s.pos.step, "draw");
    assert.equal(currentPlayer(walk(s, "next", "orcs", "dwarves", "refill", "draw", "next")), "Ania");
  });

  it("solo: leżące machiny stawia się dopiero po uruchomieniu stojących", () => {
    const s = walk(inGame("Ania"), "tower", "machines", "raise", "orcs", "siege", "siege_catapult");
    assert.match(currentStep(R, s).options[0].label, /na leżąco/);
  });

  it("trudność i liczba graczy trafiają do tekstu", () => {
    const s = startGuide(R, ["", "", ""], 10);
    assert.deepEqual(s.players, ["Gracz 1", "Gracz 2", "Gracz 3"]);
    assert.ok(currentStep(R, s).lines!.some((l) => l.includes("10 kawałków gruzu")));
    assert.ok(currentStep(R, { ...s, pos: { turn: 0, step: "s_upgrades" } }).lines![0].endsWith("graczy: 3."));
  });

  it("koniec gry: licznik w granicach, cofnięcie wraca do tego samego kroku", () => {
    const s = walk(inGame("A", "B"), "orcs");
    const win = setEnd(setEnd(s, "open"), "win");
    assert.equal(setCount(R, win, 99).count, 20);
    assert.equal(setCount(R, win, -1).count, 0);
    assert.equal(setCount(R, setEnd(s, "lose"), 99).count, 10);
    assert.deepEqual(back(back(win)), s);
  });

  it("zapis przetrwa zamknięcie aplikacji, a uszkodzony lub nieaktualny jest pomijany", async () => {
    installFakeIndexedDB();
    const db = await Db.open();
    assert.equal(restoreGuide(R, await db.getGuide(R.id)), null);
    const s = walk(inGame("A", "B"), "orcs", "siege");
    await db.saveGuide(R.id, s);
    assert.deepEqual(restoreGuide(R, await db.getGuide(R.id)), s);
    assert.equal(restoreGuide(R, { ...s, pos: { turn: 0, step: "dawny_krok" } }), null);
    assert.equal(restoreGuide(R, { version: 1 }), null);
  });

  it("adres ekranu", () => assert.deepEqual(parseRoute("#/guide/runedar"), { name: "guide", guideId: "runedar" }));
});
