import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateMatch, composeManifest, sanitizeManifest, sanitizePatch } from "../src/engine/index.ts";
import * as T from "../src/games/templates.ts";
import { stateOf } from "./helpers.ts";

const placeOf = (res: ReturnType<typeof calculateMatch>, pid: string) =>
  res.ranking.find((r) => r.player_id === pid)!.place;

describe("pakiet startowy", () => {
  it("ma 8 gier, a każdy szablon przechodzi sanitizeManifest bez ostrzeżeń i zmian", () => {
    assert.equal(T.STARTER_GAMES.length, 8);
    for (const g of T.STARTER_GAMES) {
      const { manifest, warnings } = sanitizeManifest(g);
      assert.deepEqual(warnings, [], g.meta.game_id);
      assert.deepEqual(manifest.rows.map((r) => r.id), g.rows.map((r) => r.id));
      assert.deepEqual(sanitizeManifest(manifest).manifest, manifest, `idempotencja ${g.meta.game_id}`);
    }
  });
  it("walidator nie zmienia żadnego szablonu ani nakładki z pakietu (forma kanoniczna)", () => {
    for (const g of T.STARTER_GAMES) assert.deepEqual(sanitizeManifest(g).manifest, g, g.meta.game_id);
    for (const p of T.STARTER_PATCHES) {
      const base = T.STARTER_GAMES.find((g) => g.meta.game_id === p.target_game_id)!;
      const r = sanitizePatch(p, base);
      assert.deepEqual(r.patch, p, p.patch_id);
      assert.deepEqual(r.warnings, [], p.patch_id);
    }
  });
  it("szablony są serializowalne do JSON bez strat", () => {
    for (const g of [...T.STARTER_GAMES, ...T.STARTER_PATCHES]) {
      assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
    }
  });
  it("calculateMatch nie mutuje wejścia", () => {
    const state = stateOf({ a: { birds: [1, 2] }, b: { eggs: 4 } });
    const before = structuredClone(state);
    const manifestBefore = structuredClone(T.wingspanBase);
    calculateMatch(state, T.wingspanBase);
    assert.deepEqual(state, before);
    assert.deepEqual(T.wingspanBase, manifestBefore);
  });
});

describe("Gra 1: Na Skrzydłach + Oceania", () => {
  const m = composeManifest(T.wingspanBase, [T.wingspanOceania]);
  it("nektar trafia zaraz po kartach podłożonych", () => {
    assert.deepEqual(m.rows.map((r) => r.id).slice(5, 9), ["tucked_cards", "nectar_forest", "nectar_grassland", "nectar_wetland"]);
  });
  it("pełna partia 3 graczy, w tym remis 3-osobowy w nektarze", () => {
    const res = calculateMatch(
      stateOf({
        a: { birds: [10, 5, 3], bonus_cards: [4], round_goals: [2, 3, 1, 0], eggs: 10, cached_food: 3, tucked_cards: 2, nectar_forest: 5, nectar_grassland: 4, nectar_wetland: 3 },
        b: { birds: [20], round_goals: [1, 1, 1, 1], eggs: 8, tucked_cards: 5, nectar_forest: 5, nectar_grassland: 2, nectar_wetland: 3 },
        c: { birds: [25], bonus_cards: [6], round_goals: [0, 0, 0, 0], eggs: 6, cached_food: 5, tucked_cards: 1, nectar_forest: 5, nectar_grassland: 0, nectar_wetland: 1 },
      }),
      m,
    );
    // Las: 3-way remis o 1. miejsce = floor((5+2+0)/3) = 2 każdy.
    assert.equal(res.breakdown.a.nectar_forest, 2);
    assert.equal(res.breakdown.c.nectar_forest, 2);
    // Łąka: a 5, b 2, c poniżej progu.
    assert.deepEqual([res.breakdown.a.nectar_grassland, res.breakdown.b.nectar_grassland, res.breakdown.c.nectar_grassland], [5, 2, 0]);
    // Mokradła: a i b remis o 1. = floor(7/2) = 3, c 3. miejsce = 0.
    assert.deepEqual([res.breakdown.a.nectar_wetland, res.breakdown.b.nectar_wetland, res.breakdown.c.nectar_wetland], [3, 3, 0]);
    assert.deepEqual(res.totals, { a: 53, b: 44, c: 45 });
    assert.deepEqual(res.ranking.map((r) => r.player_id), ["a", "c", "b"]);
  });
  it("remis na wyniku pyta o niewykorzystane żetony, a po wpisaniu rozstrzyga", () => {
    const inputs = { x: { birds: [30] }, y: { eggs: 30 } };
    const open = calculateMatch(stateOf(inputs), T.wingspanBase);
    assert.equal(open.needs_tie_breaker, true);
    assert.deepEqual(open.missing_tie_breaker_ids, ["unused_food"]);
    assert.deepEqual(open.tied_player_ids.sort(), ["x", "y"]);
    const closed = calculateMatch(stateOf(inputs, { tb: { unused_food: { x: 2, y: 1 } } }), T.wingspanBase);
    assert.equal(closed.needs_tie_breaker, false);
    assert.equal(closed.ranking[0].player_id, "x");
  });
  it("dodatek Europa (puste operacje) nie zmienia punktacji", () => {
    assert.deepEqual(composeManifest(T.wingspanBase, [T.wingspanEurope]), T.wingspanBase);
  });
});

describe("Gra 2: 7 Cudów Świata", () => {
  const inputs = {
    a: { military: [3, -1, -1], coins: 10, wonders: [10], civil: [3, 5, 2], commercial: [3], guilds: [6], science: { Tabliczka: 2, Cyrkiel: 1, "Koło": 1 } },
    b: { military: [-1, -1], coins: 9, wonders: [7], civil: [12], science: { Tabliczka: 3, Cyrkiel: 3, "Koło": 3 } },
    c: { military: [2], coins: 11, wonders: [8], civil: [10], commercial: [4], guilds: [6], science: { Tabliczka: 2, Cyrkiel: 1, "Koło": 1 } },
  };
  it("punktuje nację z ujemnymi żetonami, monetami i nauką", () => {
    const res = calculateMatch(stateOf(inputs), T.sevenWonders);
    assert.equal(res.breakdown.a.science, 13);
    assert.equal(res.breakdown.b.science, 48);
    assert.equal(res.breakdown.b.military, -2);
    assert.deepEqual(res.totals, { a: 46, b: 68, c: 46 });
  });
  it("remis a/c rozstrzygają surowe monety (10 vs 11), choć punkty z monet są równe", () => {
    const res = calculateMatch(stateOf(inputs), T.sevenWonders);
    assert.equal(res.breakdown.a.coins, res.breakdown.c.coins);
    assert.deepEqual(res.ranking.map((r) => [r.player_id, r.place]), [["b", 1], ["c", 2], ["a", 3]]);
  });
  it("jokery nauki są przypisywane optymalnie w pełnej partii", () => {
    const res = calculateMatch(stateOf({ a: { science: { Tabliczka: 2, Cyrkiel: 2, "Koło": 1, _wild: 1 } } }), T.sevenWonders);
    assert.equal(res.breakdown.a.science, 26);
  });
  it("ostrzega przy 8 graczach (limit 7)", () => {
    const many = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`p${i}`, {}]));
    assert.equal(calculateMatch(stateOf(many), T.sevenWonders).warnings.length, 1);
  });
});

describe("Gra 3: Kaskadia", () => {
  const animals = (bear: number, salmon: number, hawk: number, elk: number, fox: number) => ({ bear, salmon, hawk, elk, fox });
  it("3 graczy: siedliska dają 1 pkt/kafelek ORAZ przewagę bez podwójnego wpisywania", () => {
    const res = calculateMatch(
      stateOf({
        a: { ...animals(8, 5, 3, 7, 4), mountain: 6, forest: 3, prairie: 0, wetland: 2, river: 1, nature_tokens: 2 },
        b: { ...animals(4, 9, 2, 0, 6), mountain: 4, forest: 5, prairie: 0, wetland: 2, river: 0, nature_tokens: 3 },
        c: { ...animals(11, 3, 5, 5, 2), mountain: 4, forest: 2, prairie: 0, wetland: 2, river: 7, nature_tokens: 1 },
      }),
      T.cascadia,
    );
    // Góry: a 1. (6+3); b i c remis o 2. miejsce: floor(1/2) = 0.
    assert.deepEqual([res.breakdown.a.mountain, res.breakdown.b.mountain, res.breakdown.c.mountain], [9, 4, 4]);
    // Mokradła: remis 3-osobowy o 1.: floor((3+1+0)/3) = 1.
    assert.deepEqual([res.breakdown.a.wetland, res.breakdown.b.wetland, res.breakdown.c.wetland], [3, 3, 3]);
    // Lasy: b 1. (5+3), a 2. (3+1), c 3. (2).
    assert.deepEqual([res.breakdown.a.forest, res.breakdown.b.forest, res.breakdown.c.forest], [4, 8, 2]);
    assert.deepEqual(res.totals, { a: 47, b: 39, c: 46 });
  });
  it("2 graczy: skalowanie nagród (2 vs 3+)", () => {
    const win = calculateMatch(stateOf({ a: { mountain: 6 }, b: { mountain: 4 } }), T.cascadia);
    assert.deepEqual([win.breakdown.a.mountain, win.breakdown.b.mountain], [8, 4]);
    const tie = calculateMatch(stateOf({ a: { mountain: 4 }, b: { mountain: 4 } }), T.cascadia);
    assert.deepEqual([tie.breakdown.a.mountain, tie.breakdown.b.mountain], [5, 5]);
  });
  it("remis dwóch graczy o 1. miejsce przy 3+ graczach: po 2 pkt, bez 2. miejsca", () => {
    const res = calculateMatch(stateOf({ a: { river: 5 }, b: { river: 5 }, c: { river: 3 } }), T.cascadia);
    assert.deepEqual([res.breakdown.a.river, res.breakdown.b.river, res.breakdown.c.river], [7, 7, 3]);
  });
  it("tryb solo: brak przewag, +2 za siedlisko >= 7, ranga z progów", () => {
    const m = composeManifest(T.cascadia, [T.cascadiaSolo]);
    assert.deepEqual(m.meta.players, { min: 1, max: 1 });
    assert.deepEqual(m.rows.map((r) => r.id), T.cascadia.rows.map((r) => r.id));
    const solo = calculateMatch(
      stateOf(
        { me: { ...animals(10, 12, 8, 9, 6), mountain: 7, forest: 9, prairie: 6, wetland: 3, river: 0, nature_tokens: 4 } },
      ),
      m,
    );
    // Siedliska: 7 -> 9, 9 -> 11, 6 -> 6, 3 -> 3, 0 -> 0
    assert.deepEqual(
      ["mountain", "forest", "prairie", "wetland", "river"].map((h) => solo.breakdown.me[h]),
      [9, 11, 6, 3, 0],
    );
    assert.equal(solo.totals.me, 45 + 29 + 4);
    assert.equal(solo.solo?.achieved?.min_score, 70);
    assert.equal(solo.solo?.next?.min_score, 80);
  });
  it("solo: brak rangi poniżej 60, najwyższa ranga bez kolejnego progu, rekord osobisty", () => {
    const m = composeManifest(T.cascadia, [T.cascadiaSolo]);
    const low = calculateMatch(stateOf({ me: { bear: 10 } }), m);
    assert.equal(low.solo?.achieved, null);
    assert.equal(low.solo?.next?.min_score, 60);
    const st = stateOf({ me: { bear: 120 } });
    st.solo_personal_best = 100;
    const high = calculateMatch(st, m);
    assert.equal(high.solo?.achieved?.min_score, 110);
    assert.equal(high.solo?.next, null);
    assert.equal(high.solo?.beat_personal_best, true);
  });
  it("bez nakładki solo silnik nie zwraca wyniku solo", () => {
    assert.equal(calculateMatch(stateOf({ a: {}, b: {} }), T.cascadia).solo, undefined);
  });
  it("remis rozstrzygają szyszki automatycznie", () => {
    const res = calculateMatch(
      stateOf({ a: { ...animals(10, 0, 0, 0, 0), nature_tokens: 1 }, b: { ...animals(9, 0, 0, 0, 0), nature_tokens: 2 } }),
      T.cascadia,
    );
    assert.deepEqual(res.totals, { a: 11, b: 11 });
    assert.equal(res.needs_tie_breaker, false);
    assert.equal(res.ranking[0].player_id, "b");
  });
});

describe("Gra 4: Azul", () => {
  const rows = (r: number, c: number, col: number) => ({ complete_rows: r, complete_cols: c, complete_colors: col });
  it("punktuje rundy (mur - podłoga) z torem nieschodzącym poniżej 0", () => {
    const res = calculateMatch(
      stateOf({
        a: {
          rounds: [{ main: 4, penalty: 0 }, { main: 6, penalty: 2 }, { main: 8, penalty: 1 }, { main: 10, penalty: 3 }],
          ...rows(2, 1, 1),
        },
        b: {
          rounds: [{ main: 2, penalty: 3 }, { main: 5, penalty: 0 }, { main: 3, penalty: 7 }, { main: 1, penalty: 0 }, { main: 12, penalty: 0 }],
          ...rows(3, 0, 0),
        },
      }),
      T.azul,
    );
    assert.deepEqual(res.round_details.a.rounds, [4, 4, 7, 6]);
    assert.deepEqual(res.round_details.b.rounds, [0, 5, -5, 1, 12]);
    assert.deepEqual(res.totals, { a: 42, b: 19 });
  });
  it("remis: więcej pełnych rzędów wygrywa (wpis, nie punkty)", () => {
    const res = calculateMatch(
      stateOf({ a: { rounds: [{ main: 0 }], ...rows(3, 0, 0) }, b: { rounds: [{ main: 2 }], ...rows(2, 0, 0) } }),
      T.azul,
    );
    assert.deepEqual(res.totals, { a: 6, b: 6 });
    assert.equal(res.ranking[0].player_id, "a");
    assert.equal(res.needs_tie_breaker, false);
  });
});

describe("Gra 5: Wsiąść do Pociągu", () => {
  const inputs = {
    a: { routes: [6, 4, 4, 2, 1, 1], tickets_done: [20, 12, 8], tickets_failed: [6], longest_route: true },
    b: { routes: [3, 3, 5, 5, 2, 2, 1], tickets_done: [20, 5, 10, 13], longest_route: true },
    d: { routes: [6, 6], tickets_done: [10, 10, 10, 10, 7] },
  };
  it("trasy multi_instance, bilety +/-, najdłuższa trasa z remisem", () => {
    const res = calculateMatch(stateOf(inputs), T.ticketToRide);
    assert.equal(res.breakdown.a.routes, 33);
    assert.equal(res.breakdown.a.tickets_failed, -6);
    assert.deepEqual(res.totals, { a: 77, b: 91, d: 77 });
    // Obaj a i b dostają +10 za najdłuższą trasę (exclusive: false).
    assert.equal(res.breakdown.b.longest_route, 10);
  });
  it("remis: więcej ukończonych biletów (5 vs 3) wygrywa", () => {
    const res = calculateMatch(stateOf(inputs), T.ticketToRide);
    assert.deepEqual(res.ranking.map((r) => [r.player_id, r.place]), [["b", 1], ["d", 2], ["a", 3]]);
  });
});

describe("Wsiąść do Pociągu: Europa", () => {
  it("trasa z 8 pól 21, dworce po 4, najwyżej 3", () => {
    const res = calculateMatch(
      stateOf({
        a: { routes: [8, 6, 4, 3, 2, 1], tickets_done: [20, 5], tickets_failed: [8], stations: 2, longest_route: true },
        b: { stations: 5 },
        c: {},
      }),
      T.ticketToRideEurope,
    );
    // 50 za trasy + 25 - 8 + 8 + 10
    assert.deepEqual(res.totals, { a: 85, b: 12, c: 0 });
  });
  it("remis: bilety, potem mniej postawionych dworców", () => {
    const res = calculateMatch(
      stateOf({
        a: { tickets_done: [10], routes: [3], stations: 0 },
        b: { tickets_done: [10], stations: 1 },
        d: { tickets_done: [7, 7] },
      }),
      T.ticketToRideEurope,
    );
    assert.deepEqual(res.ranking.map((r) => r.player_id), ["d", "b", "a"]);
  });
});

describe("Gra 6: Zwierzęce Rewolucje + Jadłowózki", () => {
  it("bez dodatku limit graczy to 5, z dodatkiem 7", () => {
    const six = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`p${i}`, {}]));
    assert.equal(calculateMatch(stateOf(six), T.critterKitchen).warnings.length, 1);
    const withExp = composeManifest(T.critterKitchen, [T.critterKitchenFoodTrucks]);
    assert.equal(withExp.meta.players.max, 7);
    assert.equal(calculateMatch(stateOf(six), withExp).warnings.length, 0);
  });
  it("wyzwania, najlepsze dania, komplet menu, zupa, plotki, tor i wózki", () => {
    const m = composeManifest(T.critterKitchen, [T.critterKitchenFoodTrucks]);
    assert.equal(m.rows[m.rows.length - 1].id, "food_truck_bonus");
    const res = calculateMatch(
      stateOf({
        a: { challenges: [[1, 2], [3]], dish_1: 5, dish_2: 2, full_menu: true, soup: 3, critic_rumors: [2], critic_track: 10, food_truck_bonus: [1] },
        b: { dish_1: 3, dish_2: 2, soup: 3, critic_track: 4 },
      }),
      m,
    );
    // a: 6 + 1 (danie 1) + 1 (danie 2, remis) + 1 (menu) + 1 (zupa, remis) + 2 + 10 + 1 = 23
    // b: 0 + 1 (danie 2) + 1 (zupa) + 4 = 6
    assert.deepEqual(res.totals, { a: 23, b: 6 });
  });
  it("remisy przyjazne: 3 graczy z równym daniem dostaje po 1★, następny 0", () => {
    const res = calculateMatch(stateOf({ a: { dish_3: 4 }, b: { dish_3: 4 }, c: { dish_3: 4 }, d: { dish_3: 2 } }), T.critterKitchen);
    assert.deepEqual(["a", "b", "c", "d"].map((p) => res.breakdown[p].dish_3), [1, 1, 1, 0]);
  });
});

describe("Gra 7: Moje Pierwsze Zamki Burgundii", () => {
  it("live_counter sumuje klikane punkty", () => {
    const res = calculateMatch(stateOf({ a: { points: [1, 2, 3, 1, 1] }, b: { points: [3, 3] } }), T.sandcastles);
    assert.deepEqual(res.totals, { a: 8, b: 6 });
    assert.equal(placeOf(res, "a"), 1);
  });
  it("warianty 5+ i 7+ wykluczają się jak przełącznik radiowy", () => {
    assert.throws(() => composeManifest(T.sandcastles, [T.sandcastlesBasic, T.sandcastlesAdvanced]), /wykluczają/);
    const ok = composeManifest(T.sandcastles, [T.sandcastlesAdvanced, T.sandcastlesSkills]);
    assert.deepEqual(ok, T.sandcastles);
  });
  it("cofnięcie pomyłki to usunięcie ostatniego wpisu z historii", () => {
    const history = [1, 2, 3, 1];
    history.pop();
    const res = calculateMatch(stateOf({ a: { points: history } }), T.sandcastles);
    assert.equal(res.totals.a, 6);
  });
});
