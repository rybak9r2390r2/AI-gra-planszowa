// Przewodnik: spójność danych gier (losowe partie) i logika tur.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GUIDES } from "../src/games/guides.ts";
import { myceliaGuide as M } from "../src/games/guideMycelia.ts";
import { runedarGuide as R } from "../src/games/guideRunedar.ts";
import { critterGuide as C } from "../src/games/guideCritter.ts";
import { trainGuide as T } from "../src/games/guideTrain.ts";
import { STARTER_GAMES } from "../src/games/templates.ts";
import { sandcastlesGuide as K } from "../src/games/guideSandcastles.ts";
import type { GuideSpec } from "../src/games/guideTypes.ts";
import * as G from "../src/app/guide.ts";
import type { GuideState } from "../src/app/guide.ts";
import { ICON_NAMES } from "../src/app/guideArt.ts";
import { parseRoute } from "../src/app/main.ts";
import { installFakeIndexedDB } from "./fake-idb.ts";
import { Db } from "../src/app/db.ts";

/** Klika przyciski po prowadzących do nich krokach. */
const walk = (spec: GuideSpec, s: GuideState, ...path: string[]) =>
  path.reduce((st, go) => {
    const o = G.currentStep(spec, st).options.find((x) => x.go === go);
    assert.ok(o, `z ${st.pos.step} nie ma przejścia do ${go}`);
    return G.advance(spec, st, o);
  }, s);
const who = (spec: GuideSpec, s: GuideState) => s.players[G.currentPlayer(spec, s)];
const siege = (...names: string[]) => G.startGuide(R, names, 8, true);
const beach = (n = 2, choice = 1) => G.startGuide(K, ["Ania", "Bartek", "Celina"].slice(0, n), choice, true);
/** Krótka tura w Twierdzy bez kart orków. */
const pass = ["dwarves", "refill", "draw", "next"];

describe("Przewodnik: dane gier", () => {
  for (const spec of GUIDES) {
    it(`${spec.id}: losowe partie dochodzą do każdego kroku, a ikony i etapy istnieją`, () => {
      const seen = new Set<string>();
      let seed = 7;
      const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
      for (let n = spec.players.min; n <= spec.players.max; n++) {
        for (const c of spec.choice.options) {
          let s = G.startGuide(spec, Array(n).fill(""), c.value);
          for (let i = 0; i < 1200; i++) {
            if (s.end) s = G.startGuide(spec, Array(n).fill(""), c.value, true);
            const step = G.currentStep(spec, s);
            seen.add(s.pos.step);
            assert.ok(step.options.length >= 1 && step.options.length <= 4, s.pos.step);
            assert.ok(!step.stage || spec.stages.some((x) => x.id === step.stage), s.pos.step);
            for (const ic of [step.icon, ...step.options.flatMap((o) => o.icon ?? []), ...spec.rules.map((r) => r.icon), ...G.statusFor(spec, s).map((x) => x.icon)]) assert.ok(ICON_NAMES.includes(ic), `ikona ${ic}`);
            assert.doesNotMatch(JSON.stringify(step), /undefined|NaN/);
            const before = s;
            s = G.advance(spec, s, step.options[rnd(step.options.length)]);
            assert.deepEqual(G.back(spec, s).pos, before.pos, "cofnięcie wraca do poprzedniego kroku");
          }
        }
      }
      const redirects = ["machines"];
      assert.deepEqual(Object.keys(spec.steps).filter((id) => !seen.has(id) && !redirects.includes(id)), []);
    });
  }
});

describe("Przewodnik: Twierdza", () => {
  it("pyta o wieżę dopiero wtedy, gdy komuś stanęła, i tylko tę osobę", () => {
    let s = siege("Ania", "Bartek");
    assert.equal(s.pos.step, "orcs");
    s = walk(R, s, "siege", "siege_tower");
    assert.equal(s.pos.step, "place_tower");
    s = walk(R, s, "orcs", ...pass);
    assert.equal(who(R, s), "Bartek");
    assert.equal(s.pos.step, "orcs");
    s = walk(R, s, ...pass);
    assert.equal(who(R, s), "Ania");
    assert.equal(s.pos.step, "tower_ask");
    const fired = walk(R, s, "tower", "machines");
    assert.equal(fired.pos.step, "orcs");
    assert.equal(G.statusFor(R, fired)[1].value, "4");
    assert.equal(walk(R, s, "machines").pos.vars.tower, 0);
  });

  it("druga karta z wieżą, gdy pierwsza stoi u kogoś innego: działa od razu", () => {
    const s = walk(R, siege("Ania", "Bartek"), "siege", "siege_tower", "orcs", ...pass, "siege", "siege_tower");
    assert.match(G.currentStep(R, s).title, /Ania/);
    assert.equal(walk(R, s, "tower_now", "orcs").pos.vars.tower, 0);
    assert.equal(walk(R, s, "place_tower").pos.step, "place_tower");
  });

  it("solo: machina leży, w następnej turze się ją stawia, a działa w kolejnej", () => {
    let s = walk(R, siege("Ania"), "siege", "siege_catapult", "orcs", ...pass);
    assert.equal(s.pos.step, "raise_catapult");
    s = walk(R, s, "machines");
    assert.equal(s.pos.step, "orcs");
    s = walk(R, s, ...pass);
    assert.equal(s.pos.step, "catapult_ask");
  });

  it("po dwóch kartach orków nie pyta o nie aż do tasowania talii", () => {
    let s = walk(R, siege("Ania", "Bartek"), "siege", "siege_orcs", "orcs", "siege", "siege_orcs", "march", "orcs");
    assert.equal(s.pos.step, "dwarves");
    assert.equal(G.currentStep(R, walk(R, s, "refill", "draw")).title, "Dobierz 5 kart");
    s = walk(R, s, "refill", "draw", "next", ...pass);
    assert.equal(s.pos.step, "dwarves", "druga tura Ani w tej samej talii");
    s = walk(R, s, "refill", "draw");
    assert.match(G.currentStep(R, s).title, /Potasuj/);
    assert.equal(walk(R, s, "next", ...pass).pos.step, "orcs", "nowa talia");
  });

  it("tunel: gobliny, nowy gruz, a po piątej sekcji wygrana", () => {
    let s = walk(R, siege("A", "B"), "dwarves");
    for (let i = 0; i < 4; i++) s = walk(R, s, "tunnel", "dwarves", "rubble", "dwarves");
    s = walk(R, s, "tunnel", "dwarves", "win");
    assert.equal(s.end, "win");
    assert.equal(G.setCount(R, s, 99).count, 20);
    assert.equal(G.back(R, s).pos.step, "dwarves");
  });

  it("piąty żeton trolla: aplikacja sama ogłasza klęskę", () => {
    const base = siege("A", "B");
    const s = walk(R, { ...base, pos: { ...base.pos, vars: { trolls: 4, tower: 1 } } }, "siege", "siege_tower", "tower_now", "orcs");
    assert.equal(s.end, "lose");
    assert.match(G.lostReason(R, s)!, /trolla/);
    assert.equal(G.back(R, s).end, null);
  });
});

describe("Przewodnik: Zamki", () => {
  it("runda: każdy używa dwóch kostek na zmianę, a potem zaczyna następna osoba", () => {
    let s = beach(3);
    const order: string[] = [];
    for (let i = 0; i < 12; i++) {
      if (s.pos.step === "roll") {
        order.push("|");
        s = walk(K, s, "choose");
      }
      order.push(who(K, s)[0]);
      s = walk(K, s, "beetle", "next");
    }
    assert.equal(order.join(""), "|ABCABC|BCABCA");
  });

  it("chrząszcz tylko wtedy, gdy tura nic nie dała", () => {
    assert.equal(walk(K, beach(), "choose", "lift", "deco", "beetle").pos.step, "beetle");
    assert.equal(walk(K, beach(), "choose", "lift", "animal", "animal_out", "deco", "beetle").pos.step, "beetle");
    assert.equal(walk(K, beach(), "choose", "lift", "animal", "animal_in", "deco", "cover").pos.step, "cover");
  });

  it("liczby dekoracji i kroki zależą od graczy i wariantu", () => {
    const at = (n: number, choice: number) => walk(K, G.startGuide(K, Array(n).fill(""), choice), "k_village", "k_crest", "k_deco");
    assert.match(G.currentStep(K, at(2, 1)).lines![0], /po 4 dekoracji/);
    assert.match(G.currentStep(K, at(3, 1)).lines![0], /po 6 dekoracji/);
    assert.equal(G.setupProgress(K, at(2, 1)).of, 4);
    assert.equal(G.setupProgress(K, at(2, 3)).of, 5);
    assert.equal(walk(K, at(2, 1), "k_skills").pos.step, "roll");
  });

  it("meta: dogrywamy rundę, potem wybór zwycięzców", () => {
    let s = G.playLastRound(G.openEnd(walk(K, beach(), "choose")));
    assert.ok(G.lastRound(s));
    s = walk(K, s, "beetle", "next", "beetle", "next", "beetle", "next", "beetle");
    assert.equal(G.nextLabel(K, s, { label: "", go: "next" }), "Koniec gry!");
    s = walk(K, s, "next");
    assert.equal(s.end, "open");
    assert.deepEqual(G.toggleWinner(G.toggleWinner(s, 0), 1).winners, [0, 1]);
    assert.equal(G.back(K, s).pos.step, "beetle");
    assert.equal(G.back(K, s).end, null);
  });
});

describe("Przewodnik: Mycelia", () => {
  const forest = (n: number, choice = 1) => G.startGuide(M, ["Ania", "Bartek", "Celina", "Darek"].slice(0, n), choice, true);

  it("świątynia: 10, 15 i 20 kropel, a solo jak dla dwóch osób", () => {
    for (const [n, drops] of [[1, 10], [2, 10], [3, 15], [4, 20]]) assert.match(G.currentStep(M, walk(M, forest(n), "tidy")).note!, new RegExp(`to ${drops} kropel`));
  });

  it("rundy zaczyna zawsze ta sama osoba, a dogrywka daje każdemu tyle samo tur", () => {
    let s = walk(M, forest(3), "tidy", "rotate", "draw", "next");
    assert.equal(who(M, s), "Bartek");
    s = G.playLastRound(G.openEnd(s));
    const tidy = G.currentStep(M, walk(M, s, "tidy"));
    assert.deepEqual(tidy.options.map((o) => o.go), ["draw"], "świątyni już się nie obraca");
    s = walk(M, s, "tidy", "draw", "next");
    assert.equal(who(M, s), "Celina");
    assert.equal(walk(M, s, "tidy", "draw", "next").end, "open");
    assert.equal(who(M, walk(M, forest(2), "tidy", "draw", "next", "tidy", "draw", "next")), "Ania");
  });

  it("solo: Gwidyon po każdej turze, tasowanie po piątej karcie, wygrać może też on", () => {
    let s = forest(1);
    for (let i = 1; i <= 6; i++) {
      s = walk(M, s, "tidy", "draw", "ghost");
      assert.equal(/piąta/.test(G.currentStep(M, s).lines!.join()), i === 5);
      s = walk(M, s, "next");
    }
    assert.deepEqual(G.contenders(M, s), ["Ania", "Gwidyon"]);
    assert.deepEqual(G.contenders(K, beach()), ["Ania", "Bartek"]);
  });

  it("karty rozszerzenia mają swoje zasady, a tytuły się nie powtarzają", () => {
    const titles = (n: number, choice: number) => G.rulesFor(M, forest(n, choice)).map((r) => r.title);
    assert.ok(!titles(2, 1).includes("Błyskawica"));
    assert.ok(titles(2, 2).includes("Błyskawica"));
    for (const n of [1, 2]) assert.equal(new Set(titles(n, 2)).size, titles(n, 2).length);
  });
});

describe("Przewodnik: Wsiąść do Pociągu", () => {
  const rail = (n: number, map = 1) => G.startGuide(T, ["Ania", "Bartek", "Celina"].slice(0, n), map, true);
  const drive = ["cards", "next"];

  it("po sygnale każdy ma jeszcze jedną turę, łącznie z osobą, która go dała", () => {
    let s = walk(T, rail(3), ...drive, "route", "last");
    const order: string[] = [];
    while (!s.end) {
      order.push(who(T, s)[0]);
      s = walk(T, s, ...drive);
    }
    assert.equal(order.join(""), "CAB");
    assert.ok(!G.back(T, s).end);
    let b = G.playLastRound(G.openEnd(walk(T, rail(2), "route")), T);
    b = walk(T, b, "next", ...drive);
    assert.equal(who(T, b), "Ania");
    assert.equal(walk(T, b, ...drive).end, "open");
  });

  it("Europa: dworzec, inna punktacja i 2 wagoniki", () => {
    const has = (map: number) => G.currentStep(T, rail(2, map)).options.some((o) => o.go === "station");
    assert.deepEqual([has(1), has(2)], [false, true]);
    assert.match(G.currentStep(T, walk(T, rail(2, 1), "route")).options[1].label, /3 wagoniki/);
    const eu = G.currentStep(T, walk(T, rail(2, 2), "route"));
    assert.match(eu.options[1].label, /2 wagoniki/);
    assert.match(eu.note!, /8 pól 21/);
  });
});

describe("Przewodnik: Zwierzęce Rewolucje", () => {
  const bistro = (n: number, choice = 1) => G.startGuide(C, ["Ania", "Bartek", "Celina", "Darek", "Ewa"].slice(0, n), choice, true);
  /** Zakupy we wszystkich lokacjach. */
  const shopping = (s: GuideState) => {
    const seen: string[] = [];
    while (s.pos.step === "shop") {
      seen.push(G.currentStep(C, s).title);
      s = G.advance(C, s, G.currentStep(C, s).options[0]);
    }
    return { s, seen };
  };

  it("lokacje zależą od liczby graczy, a każda runda zaczyna od Zupowozu", () => {
    for (const [n, count] of [[1, 5], [2, 5], [3, 6], [5, 8]]) {
      const { s, seen } = shopping(walk(C, bistro(n), "plan", "run", "shop"));
      assert.equal(seen.length, count);
      assert.deepEqual([seen[0], seen.at(-1)], ["Zupowóz", "Akademia"]);
      assert.equal(s.pos.vars.place, 0);
    }
  });

  it("7 rund: wyzwania po 3 i 6, limit lodówki 5 i 10, po 7 krytyk i punktacja", () => {
    let s = bistro(2);
    const log: string[] = [];
    for (let r = 1; r <= 7; r++) {
      assert.equal(s.pos.turn, r - 1);
      const start = G.currentStep(C, s).lines!.join(" ");
      assert.equal(/blokady/.test(start), r === 3 || r === 6);
      assert.equal(/wyzwanie/.test(start), r < 7);
      s = shopping(walk(C, s, "plan", "run", "shop")).s;
      if (r === 7) s = walk(C, s, "critic", "end");
      else if (r % 3 === 0) {
        s = walk(C, s, "dishes", "fridge");
        log.push(`${r}:${G.currentStep(C, s).title}`);
        s = walk(C, s, "next");
      } else s = walk(C, s, "next");
    }
    assert.deepEqual(log, ["3:Lodówka mieści 5", "6:Lodówka mieści 10"]);
    assert.equal(s.end, "open");
    assert.equal(G.back(C, s).pos.step, "critic");
  });

  it("punktacja prowadzi do istniejących szablonów kalkulatora", () => {
    for (const g of GUIDES) if (g.end.kind === "score") {
      const { game } = g.end;
      for (const o of g.choice.options) {
      const id = game(G.context(g, G.startGuide(g, [], o.value)));
      const t = STARTER_GAMES.find((x) => x.meta.game_id === id);
      assert.ok(t, id);
      assert.ok(t.meta.players.max >= g.players.max);
      }
    }
  });
});

describe("Przewodnik: zapis", () => {
  it("przetrwa zamknięcie aplikacji, a uszkodzony lub stary jest pomijany", async () => {
    installFakeIndexedDB();
    const db = await Db.open();
    assert.equal(G.restoreGuide(R, await db.getGuide(R.id)), null);
    const s = walk(R, siege("A", "B"), "siege");
    await db.saveGuide(R.id, s);
    assert.deepEqual(G.restoreGuide(R, await db.getGuide(R.id)), s);
    assert.equal(G.restoreGuide(R, { ...s, pos: { ...s.pos, step: "dawny_krok" } }), null);
    assert.equal(G.restoreGuide(R, { version: 1, players: ["A"], trail: [] }), null);
  });

  it("adres ekranu", () => assert.deepEqual(parseRoute("#/guide/runedar"), { name: "guide", guideId: "runedar" }));
});
