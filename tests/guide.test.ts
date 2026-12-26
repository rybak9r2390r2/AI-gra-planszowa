import {feeder} from "../src/games/tableCards.ts";
import {cardCounters} from "../src/games/guideWingspan.ts";
import {pantryFor,tableCards} from "../src/games/tableCards.ts";
import {publicBoard} from "../src/app/tableLink.ts";
// Przewodnik: spójność danych gier (losowe partie) i logika tur.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GUIDES } from "../src/games/guides.ts";
import { myceliaGuide as M } from "../src/games/guideMycelia.ts";
import { runedarGuide as R } from "../src/games/guideRunedar.ts";
import { wingspanGuide as W } from "../src/games/guideWingspan.ts";
import { critterGuide as C } from "../src/games/guideCritter.ts";
import { trainGuide as T } from "../src/games/guideTrain.ts";
import { STARTER_GAMES } from "../src/games/templates.ts";
import { sandcastlesGuide as K } from "../src/games/guideSandcastles.ts";
import type { GuideSpec } from "../src/games/guideTypes.ts";
import * as G from "../src/app/guide.ts";
import type { GuideState } from "../src/app/guide.ts";
import { ICON_NAMES, SCENE_NAMES } from "../src/app/guideArt.ts";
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
          if(spec===W) s.pos.vars.basic=1;
          for (let i = 0; i < 1200; i++) {
            if (s.end) s = G.startGuide(spec, Array(n).fill(""), c.value, true);
            const step = G.currentStep(spec, s);
            seen.add(s.pos.step);
            const slots = [...(step.row ?? []), ...step.options.flatMap((o) => o.slots ?? [])];
            assert.ok(!step.scene || SCENE_NAMES.includes(step.scene), step.scene);
            const moves = [...step.options, ...slots.flatMap((x) => x.tap ?? [])];
            assert.ok(step.options.length >= 1 && step.options.length <= (step.pad ? 10 : 4), s.pos.step);
            assert.ok(!step.stage || spec.stages.some((x) => x.id === step.stage), s.pos.step);
            for (const ic of [step.icon, ...step.options.flatMap((o) => o.icon ?? []), ...slots.map((x) => x.icon), ...(step.gains ? [step.gains.icon] : []), ...spec.rules.map((r) => r.icon), ...G.statusFor(spec, s).map((x) => x.icon)]) assert.ok(ICON_NAMES.includes(ic), `ikona ${ic}`);
            assert.doesNotMatch(JSON.stringify(step), /undefined|NaN/);
            const before = s;
            s = G.advance(spec, s, moves[rnd(moves.length)]);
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

describe("Przewodnik: Na Skrzydłach", () => {
  const fly = (n = 2, choice = 2) => G.startGuide(W, ["Ania", "Bartek", "Celina", "Darek"].slice(0, n), choice, true);
  const pick = (s: GuideState, label: string) => {
    const o = G.currentStep(W, s).options.find((x) => x.label === label);
    assert.ok(o, `${s.pos.step}: ${label}`);
    return G.advance(W, s, o);
  };
  const bird = (s: GuideState, home: string, points: number, power = "Bez mocy") => {
    const out = pick(pick(pick(walk(W, s, "bird"), home), String(points)), power);
    return power === "Biała" ? walk(W, out, "next") : out;
  };
  const subs = (s: GuideState) => G.currentStep(W, s).options.map((o) => o.sub);
  const text = (s: GuideState) => { const x = G.currentStep(W, s); return [x.title, ...(x.offers ?? []), ...(x.lines ?? []), x.alert ?? ""].join(" "); };
  const board = (s: GuideState, p: number) => W.team!.board(G.context(W, s), p).map((o) => o.slots!.filter((x) => x.kind === "bird").map((x) => `${x.label}${x.power}`));
  /** Sama akcja siedliska. */
  const visit = (s: GuideState, home: string) => walk(W, s, home, "next");

  it("pole siedliska i koszt w jajach wynikają z ptaków tej osoby", () => {
    let s = fly();
    assert.deepEqual(subs(s).slice(1), ["Weź 1 kość", "Złóż 1 jajo", "Dobierz karty: pole 1"]);
    s = bird(s, "Las", 3);
    assert.deepEqual(subs(s).slice(1, 3), ["Weź 1 kość", "Złóż 1 jajo"], "Bartek ma pustą planszę");
    s = visit(s, "laka");
    assert.deepEqual(subs(s).slice(1, 3), ["Weź 2 kości", "Złóż 1 jajo"]);
    assert.deepEqual(subs(walk(W, s, "bird")), ["Oddaj 1 jajo", "Bez jaj", "Bez jaj"]);
    assert.match(text(walk(W, s, "las")), /Weź 2 kości z karmnika.*rzuć wszystkimi/);
    assert.deepEqual(subs(fly(2, 1)).slice(1), ["Weź 1 kość", "Złóż 2 jaja", "Dobierz 1 kartę"], "plansza podstawowa");
  });

  it("brązowe moce idą od prawej, a inne kolory przypominają się we właściwej chwili", () => {
    let s = fly();
    s = bird(s, "Las", 1, "Brązowa");
    s = bird(s, "Łąka", 2, "Różowa");
    s = bird(s, "Las", 3, "Biała");
    s = visit(s, "woda");
    s = bird(s, "Las", 4, "Brązowa");
    s = bird(s, "Mokradła", 0, "Turkusowa");
    const forest = walk(W, s, "las");
    assert.match(text(forest), /brązowe moce po kolei: pole 3, pole 1\./);
    assert.match(text(forest), /różowa moc\? Bartek: Łąka, pole 1\./);
    assert.deepEqual(G.currentStep(W, forest).row!.map((x) => x.order ?? 0), [2, 0, 1, 0, 0, 0]);
    assert.doesNotMatch(text(walk(W, visit(s, "las"), "las")), /różowa/, "własna różowa moc nie działa w swojej turze");
    while (s.pos.step === "turn") s = visit(s, "laka");
    assert.match(text(s), /Turkusowe moce działają teraz\. Bartek: Mokradła, pole 1/);
  });

  it("ptaka można przenieść albo zdjąć, także na planszy innej osoby, i wraca się do gry", () => {
    let s = bird(bird(fly(), "Las", 5, "Brązowa"), "Las", 2);
    s = bird(s, "Las", 7);
    const tap = (st: GuideState, p: number, row: number, i: number) => G.advance(W, st, W.team!.board(G.context(W, st), p)[row].slots![i].tap!);
    let t = pick(tap(s, 0, 0, 0), "Przenieś na Łąkę");
    assert.equal(t.pos.step, "turn");
    assert.deepEqual(board(t, 0), [["7none"], ["5brown"], []]);
    t = pick(tap(t, 1, 0, 0), "Zdejmij z planszy");
    assert.deepEqual(board(t, 1), [[], [], []]);
    assert.deepEqual(board(G.back(W, G.back(W, t)), 1), [["2none"], [], []]);
    // W trakcie akcji: co już wzięte, nie zmienia się po przelocie ptaka.
    let a = walk(W, visit(s, "laka"), "las");
    assert.match(text(a), /Weź 2 kości/);
    a = pick(G.advance(W, a, G.currentStep(W, a).row![1].tap!), "Przenieś na Mokradła");
    assert.equal(a.pos.step, "las");
    assert.match(text(a), /Weź 2 kości/);
    assert.deepEqual(board(a, 0), [["5brown"], [], ["7none"]]);
  });

  it("8, 7, 6, 5 tur, zmiana pierwszej osoby, cele i punkty trafiają do kalkulatora", () => {
    let s = bird(bird(fly(), "Las", 5), "Łąka", 9);
    const starts: string[] = [];
    let turns = 2;
    while (!s.end) {
      if (s.pos.step === "round_end") {
        starts.push(`${turns}`);
        s = pick(pick(walk(W, s, "goal"), "4"), "1");
        if (s.pos.vars.cel_0_3 !== undefined) { s = walk(W, s, "end"); continue; }
        starts.push(who(W, s));
        s = walk(W, s, "turn");
      }
      s = visit(s, "laka");
      turns++;
    }
    assert.deepEqual(starts, ["16", "Bartek", "30", "Ania", "42", "Bartek", "52"]);
    assert.equal(G.back(W, s).pos.step, "fresh");
    assert.equal(W.team!.points(G.context(W, s), 1), 13);
    assert.ok(W.end.kind === "score");
    assert.deepEqual(W.end.fill!(G.context(W, s)), {
      patches: ["wingspan-exp-oceania"],
      inputs: [{ birds: [5], round_goals: [4, 4, 4, 4] }, { birds: [9], round_goals: [1, 1, 1, 1] }],
    });
  });

  it("pełne plansze: znika zagrywanie ptaków", () => {
    const s = fly();
    for (const home of ["las", "laka", "woda"]) for (let i = 0; i < 5; i++) s.pos.vars[`b_0_${home}_${i}`] = 11;
    assert.deepEqual(G.currentStep(W, s).options.map((o) => o.go), ["las", "laka", "woda"]);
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

it("Sama instrukcja · dwie osoby, cztery rundy bez przepisywania kart",()=>{
  let s=G.startGuide(W,["Ola","Jan"],2);
  s.pos.vars.basic=1;
  let actions=0;
  for(let i=0;i<180&&!s.end;i++){
    const step=G.currentStep(W,s);
    assert.ok(!["place","power","goal"].includes(s.pos.step));
    const o=s.pos.step==="turn"?step.options[actions++%4]:step.options[0];
    const next=G.advance(W,s,o);
    if(s.pos.step==="simple"){
      assert.equal(next.pos.turn,s.pos.turn+1);
      assert.deepEqual(G.back(W,next).pos,s.pos);
    }
    s=G.restoreGuide(W,JSON.parse(JSON.stringify(next)))!;
  }
  assert.equal(actions,52);
  assert.equal(s.end,"open");
});

it("TV pokazuje kolejność mocy tylko w wybranym siedlisku i ukrywa sterowanie",()=>{
  const s=G.startGuide(W,["Ola","Jan"],1,true);
  Object.assign(s.pos.vars,{b_0_las_0:31,b_0_las_1:12,b_0_las_2:21,b_1_las_0:13});
  const turn=walk(W,s,"las");
  const board=publicBoard(W,turn);
  assert.equal(board.activeTone,"las");
  assert.deepEqual(board.players[0].rows[0].slots!.slice(0,3).map(x=>x.order),[2,undefined,1]);
  assert.match(board.reaction??"",/Jan/);
  assert.doesNotMatch(JSON.stringify(board),/"(tap|set|vars|trail)"/);
  assert.equal(publicBoard(W,walk(W,turn,"next")).activeTone,undefined);
});

it("Zmiana prowadzenia zachowuje planszę, gracza i cofanie",()=>{
  const s=G.startGuide(W,["Ola","Jan"],2,true);
  s.pos.vars.b_0_las_0=31;
  const basic=G.switchGuidance(W,s);
  assert.equal(G.currentStep(W,basic).options[0].go,"simple");
  const action=G.advance(W,basic,G.currentStep(W,basic).options[1]);
  assert.throws(()=>G.switchGuidance(W,action));
  const next=G.advance(W,action,G.currentStep(W,action).options[0]);
  const full=G.switchGuidance(W,next);
  assert.equal(full.pos.turn,1);
  assert.equal(full.pos.vars.b_0_las_0,31);
  assert.equal(full.choice,2);
  assert.deepEqual(G.back(W,full).pos,next.pos);
  assert.deepEqual(G.back(W,basic).pos,s.pos);
  assert.equal(G.restoreGuide(W,full)?.pos.vars.basic,0);
});

it("Asystent · dwa ptaki w jednej turze, prywatne zapasy, płatność i cofanie",()=>{
  const s=G.startGuide(W,["Ola","Jan"],2,true);
  Object.assign(s.pos.vars,{food_0_nectar:1,food_0_worm:1,food_0_fruit:1,food_1_worm:3});
  const first=walk(W,s,"bird","place");
  const wren=tableCards(G.context(W,first)).find(x=>x.bird.power==="white")!;
  const white=G.advance(W,first,wren.play(["nectar"]));
  assert.equal(white.pos.turn,0);
  assert.equal(pantryFor(G.context(W,white)).spent[0],1);
  const second=walk(W,white,"place");
  const cards=tableCards(G.context(W,second));
  assert.ok(!cards.some(x=>x.bird.power==="white"));
  const bird=cards.find(x=>x.bird.points===3)!;
  assert.equal(bird.eggs,1);
  assert.throws(()=>bird.play(["nectar"]));
  const next=G.advance(W,second,bird.play(["fruit","worm"]));
  assert.equal(next.pos.turn,1);
  assert.equal(pantryFor(G.context(W,next)).stock.worm,3);
  assert.equal(next.pos.vars.food_0_worm,0);
  const tv=publicBoard(W,next);
  assert.equal(tv.players[0].points,4);
  assert.equal(tv.players[0].rows[0].slots![1].name,bird.bird.name);
  assert.doesNotMatch(JSON.stringify(tv),/food_|spent_|supplies/);
  assert.deepEqual(G.back(W,next).pos,second.pos);
});

it("Znaczniki podążają za ptakiem, nie za numerem pola, i trafiają do arkusza",()=>{
  const s=G.startGuide(W,["Ola","Jan"],2,true);
  Object.assign(s.pos.vars,{b_0_las_0:312,b_0_las_1:21,b_0_las_0_eggs:2,b_0_las_0_cached_food:1,b_0_las_1_tucked_cards:4});
  const tap=(st:GuideState,r:number)=>G.advance(W,st,W.team!.board(G.context(W,st),0)[r].slots![0].tap!);
  const a=tap(s,0);
  const t=G.advance(W,a,G.currentStep(W,a).options.find(o=>o.label.includes("Łąkę"))!);
  const board=publicBoard(W,t);
  assert.equal(board.players[0].points,10);
  assert.equal(board.players[1].points,0);
  assert.equal(board.players[0].rows[0].slots![0].bonus,4);
  assert.equal(board.players[0].rows[1].slots![0].bonus,3);
  assert.equal(t.pos.vars.b_0_las_1_tucked_cards,0);
  assert.ok(W.end.kind==="score");
  const fill=W.end.fill!(G.context(W,t));
  assert.deepEqual(fill.inputs[0],{birds:[2,1],round_goals:[0,0,0,0],eggs:2,cached_food:1,tucked_cards:4});
  const remove=tap(t,1);
  const next=G.advance(W,remove,G.currentStep(W,remove).options.at(-1)!);
  assert.equal(publicBoard(W,next).players[0].points,6);
  assert.equal(publicBoard(W,G.back(W,next)).players[0].points,10);
});

it("Łąka zaczyna z nowym limitem, a gniazda znanych ptaków mają własne pojemności",()=>{
  const s=G.startGuide(W,["Ola","Jan"],2,true);
  Object.assign(s.pos.vars,{b_0_las_0:413,b_0_laka_0:151,laid:2});
  const t=walk(W,s,"laka");
  assert.equal(t.pos.vars.laid,0);
  const [a,b]=cardCounters(G.context(W,t));
  assert.equal(a.capacity,2);
  assert.throws(()=>a.change("eggs",3));
  assert.throws(()=>b.change("cached_food",-1));
  assert.deepEqual(b.change("eggs",3),{b_0_laka_0_eggs:3});
});

it("Asystent prowadzi od prawej, dopisuje tylko wybrany pokarm i pamięta postęp",()=>{
  const s=G.startGuide(W,["Ola","Jan"],2,true);
  Object.assign(s.pos.vars,{b_0_las_0:151,b_0_las_1:212,b_0_las_2:331});
  const first=walk(W,s,"las","las");
  assert.match(G.currentStep(W,first).title,/Oskomik/);
  assert.equal(publicBoard(W,first).players[0].rows[0].slots![2].activating,true);
  const second=G.advance(W,first,G.currentStep(W,first).options[0]);
  assert.equal(second.pos.turn,0);
  assert.equal(second.pos.vars.food_0_worm,1);
  assert.match(G.currentStep(W,G.restoreGuide(W,second)!).title,/Łuszczyk/);
  const next=G.advance(W,second,G.currentStep(W,second).options[0]);
  assert.equal(next.pos.turn,1);
  assert.equal(next.pos.vars.food_0_fruit,1);
  assert.deepEqual(G.back(W,next).pos,second.pos);
  const skip=G.advance(W,second,G.currentStep(W,second).options.at(-1)!);
  assert.equal(skip.pos.vars.food_0_fruit,undefined);
});

it("Dziwogon reaguje na nektar rywala raz między turami i odblokowuje się po turze właściciela",()=>{
  const s=G.startGuide(W,["Ola","Jan","Iga"],2,true);
  s.pos.vars.b_2_las_0=413;
  const take=(t:GuideState)=>{
    const a=walk(W,t,"las");
    return G.advance(W,a,feeder(G.context(W,a)).options[0]);
  };
  const ask=take(s);
  assert.match(G.currentStep(W,ask).title,/Iga · Dziwogon/);
  const received=G.advance(W,ask,G.currentStep(W,ask).options[0]);
  assert.equal(received.pos.vars.food_2_nectar,1);
  assert.equal(received.pos.vars.food_0_nectar,1);
  assert.equal(received.pos.vars.picked,1);
  const jan=take(walk(W,received,"next"));
  assert.equal(jan.pos.vars.reaction,0);
  const iga=take(walk(W,jan,"next"));
  assert.equal(iga.pos.vars.reaction,0);
  assert.equal(take(walk(W,iga,"next")).pos.vars.reaction,3);
  const skip=G.advance(W,ask,G.currentStep(W,ask).options[1]);
  assert.equal(skip.pos.vars.food_2_nectar,undefined);
  assert.equal(take(walk(W,skip,"next")).pos.vars.reaction,3);
});
