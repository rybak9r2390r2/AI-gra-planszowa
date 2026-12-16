import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractImportPayload, fromBase64Url, inflateRaw, packJson, toBase64Url, unpackJson, deflateRaw } from "../src/share/codec.ts";
import { applyMerge, backupBundle, bundleFileName, gameBundle, parseBundle, planMerge, sameJson, setAllConflicts, setDecision, stripSecrets } from "../src/share/bundle.ts";
import type { Bundle, Existing } from "../src/share/bundle.ts";
import { byteCapacity, encodeQr } from "../src/share/qr.ts";
import * as M from "../src/app/match.ts";
import * as T from "../src/games/templates.ts";

const wingPatches = M.patchesFor("wingspan-base", T.STARTER_PATCHES);

describe("kodek linku (deflate-raw + Base64URL)", () => {
  it("Base64URL: bez +, / i =; dowolne bajty w obie strony", () => {
    const bytes = new Uint8Array(256).map((_, i) => i);
    const s = toBase64Url(bytes);
    assert.doesNotMatch(s, /[+/=]/);
    assert.deepEqual(fromBase64Url(s), bytes);
    assert.deepEqual(fromBase64Url(toBase64Url(new Uint8Array([]))), new Uint8Array([]));
    assert.throws(() => fromBase64Url("ab$c"), /niedozwolone/);
  });
  it("pakowanie i rozpakowanie gry z nakładkami (polskie znaki, emoji)", async () => {
    const b = gameBundle({ ...T.wingspanBase, meta: { ...T.wingspanBase.meta, title: "Na Skrzydłach 🐦 źdźbło" } }, wingPatches);
    const packed = await packJson(b);
    assert.match(packed, /^1[A-Za-z0-9_-]+$/);
    assert.deepEqual(await unpackJson(packed), b);
  });
  it("kompresja realnie zmniejsza szablon i mieści go w jednym kodzie QR", async () => {
    for (const g of T.STARTER_GAMES) {
      const b = gameBundle(g, M.patchesFor(g.meta.game_id, T.STARTER_PATCHES), new Date(), { scoreOnly: true });
      const json = JSON.stringify(b).length;
      const link = `https://example.github.io/AI-gra-planszowa/#import=${await packJson(b)}`;
      assert.ok(link.length < json, `${g.meta.game_id}: ${link.length} < ${json}`);
      assert.ok(link.length <= byteCapacity(40, "L"), `${g.meta.game_id}: link ${link.length} B mieści się w QR`);
      encodeQr(link, { ecc: "L" });
    }
  });
  it("„Tylko punktacja” usuwa Asystenta z gry i nakładek; plik .json zawiera pełną grę", () => {
    const patches = M.patchesFor("wingspan-base", T.STARTER_PATCHES);
    const full = gameBundle(T.wingspanBase, patches);
    const lean = gameBundle(T.wingspanBase, patches, new Date(), { scoreOnly: true });
    assert.ok(full.games[0].flow);
    assert.ok(full.patches.some((p) => p.operations.flow));
    assert.equal(lean.games[0].flow, undefined);
    assert.ok(lean.patches.every((p) => !p.operations.flow));
    assert.deepEqual(lean.games[0].rows, T.wingspanBase.rows);
    assert.ok(T.wingspanBase.flow, "oryginał nietknięty");
  });
  it("import „Tylko punktacja” zachowuje lokalnego Asystenta; zmiana punktacji nadal jest konfliktem", async () => {
    const patches = M.patchesFor("wingspan-base", T.STARTER_PATCHES);
    const lean = (await unpackJson(await packJson(gameBundle(T.wingspanBase, patches, new Date(), { scoreOnly: true })))) as Bundle;
    const { bundle } = parseBundle(lean);
    assert.equal(bundle.score_only, true);
    const ex: Existing = { games: [T.wingspanBase], patches, matches: [], players: [] };
    const plan = planMerge(bundle, ex);
    assert.ok(plan.every((i) => i.status === "identical"), "ta sama punktacja = już masz (mimo braku flow w linku)");
    const edited = parseBundle(JSON.parse(JSON.stringify({ ...lean, games: [{ ...lean.games[0], meta: { ...lean.games[0].meta, title: "Skrzydła (dom)" } }] }))).bundle;
    const plan2 = setAllConflicts(planMerge(edited, ex), "overwrite");
    const res = applyMerge(edited, plan2, ex);
    assert.equal(res.games[0].meta.title, "Skrzydła (dom)");
    assert.deepEqual(res.games[0].flow, T.wingspanBase.flow, "Asystent z lokalnej wersji zostaje");
    // Pełna paczka (.json) z Asystentem nadpisuje także Asystenta.
    const full = parseBundle(JSON.parse(JSON.stringify(gameBundle({ ...T.wingspanBase, flow: undefined }, [])))).bundle;
    const res2 = applyMerge(full, setAllConflicts(planMerge(full, ex), "overwrite"), ex);
    assert.equal(res2.games[0].flow, undefined);
  });
  it("uszkodzony link, zła wersja, bomba kompresyjna", async () => {
    const good = await packJson({ a: 1 });
    await assert.rejects(unpackJson(good.slice(0, -4) + "AAAA"), /uszkodzony|poprawnych/);
    await assert.rejects(unpackJson("9" + good.slice(1)), /wersja/);
    const bomb = await deflateRaw(new Uint8Array(3 * 1024 * 1024));
    await assert.rejects(inflateRaw(bomb), /zbyt duże/);
  });
  it("wyciąga ładunek z pełnego linku, fragmentu i surowego tekstu", () => {
    assert.equal(extractImportPayload("https://x.pl/app/#import=1AbC_-9"), "1AbC_-9");
    assert.equal(extractImportPayload("#import=1abcdefgh"), "1abcdefgh");
    assert.equal(extractImportPayload("  1abcdefghij  "), "1abcdefghij");
    assert.equal(extractImportPayload("https://x.pl/"), null);
  });
});

describe("paczki .json i brak klucza API", () => {
  const src = {
    games: [T.azul],
    patches: [],
    matches: [],
    players: [{ id: "pl_ala", name: "Ala", last_used: "2026-01-01" }],
    settings: { theme: "dark", view_mode: "table", gemini_api_key: "AIzaSEKRET", api_key: "x", starter_pack_version: 2 },
  };
  it("kopia zapasowa: tylko bezpieczne ustawienia, żadnego klucza w całym pliku", () => {
    const b = backupBundle(src as any);
    const json = JSON.stringify(b);
    assert.equal(json.includes("AIza"), false);
    assert.equal(/api_?key/i.test(json), false);
    assert.deepEqual(b.settings, { view_mode: "table", theme: "dark" });
    assert.equal(b.kind, "backup");
  });
  it("stripSecrets usuwa klucze rekurencyjnie, także w zagnieżdżonych obiektach i tablicach", () => {
    const out = stripSecrets({ a: 1, nested: [{ apiKey: "x", ok: 2 }, { deep: { secret_token: "y", z: 3 } }] });
    assert.deepEqual(out, { a: 1, nested: [{ ok: 2 }, { deep: { z: 3 } }] });
  });
  it("import: klucz wstrzyknięty do pliku jest odrzucany", () => {
    const evil = { ...backupBundle(src as any), settings: { theme: "light", gemini_api_key: "AIzaWSTRZYK" }, ai: { gemini_api_key: "AIzaX" } };
    const { bundle } = parseBundle(JSON.parse(JSON.stringify(evil)));
    assert.equal(JSON.stringify(bundle).includes("AIza"), false);
    assert.deepEqual(bundle.settings, { theme: "light" });
  });
  it("paczka gry zawiera tylko nakładki tej gry", () => {
    const b = gameBundle(T.wingspanBase, T.STARTER_PATCHES);
    assert.deepEqual(b.patches.map((p) => p.patch_id).sort(), ["wingspan-exp-europe", "wingspan-exp-oceania"]);
    assert.equal(bundleFileName(b, new Date("2026-12-16T10:00:00Z")), "wingspan-base-2026-12-16.json");
    assert.equal(bundleFileName(backupBundle(src as any), new Date("2026-12-16T10:00:00Z")), "kalkulator-kopia-2026-12-16.json");
  });
  it("walidacja: obcy plik, nowsza wersja, goły manifest, śmieciowe wpisy", () => {
    assert.throws(() => parseBundle({ foo: 1 }), /nie jest plik/);
    assert.throws(() => parseBundle({ format: "kalkulator-punktow", version: 99 }), /nowszej wersji/);
    const bare = parseBundle(JSON.parse(JSON.stringify(T.azul)));
    assert.equal(bare.bundle.games[0].meta.game_id, "azul");
    const dirty = parseBundle({
      format: "kalkulator-punktow", version: 1, kind: "backup",
      games: [T.azul, { meta: { title: "Pusta" }, rows: [] }, null],
      patches: [{ target_game_id: "azul", operations: { remove_row: ["nie_ma"] } }],
      matches: [{ match_id: "x" }, 5],
      players: [{ name: " Ola " }, { name: "" }],
    });
    assert.equal(dirty.bundle.games.length, 1);
    assert.equal(dirty.bundle.patches.length, 1);
    assert.equal(dirty.bundle.matches!.length, 0);
    assert.deepEqual(dirty.bundle.players!.map((p) => p.name), ["Ola"]);
    assert.ok(dirty.warnings.length >= 3);
  });
});

describe("scalanie (Merge)", () => {
  const players = [{ id: "p0", name: "Ala" }, { id: "p1", name: "Bob" }];
  const finished = M.finishMatch(M.setInput(M.createMatch(T.azul, [], [], players), "p0", "complete_rows", 2));
  const other = M.finishMatch(M.createMatch(T.azul, [], [], players));
  const ex: Existing = { games: [T.azul, T.wingspanBase], patches: [T.wingspanOceania], matches: [finished, other], players: [{ id: "pl_ala", name: "Ala" }] };
  const changedAzul = { ...T.azul, meta: { ...T.azul.meta, title: "Azul (domowe)" } };
  const newGame = { ...T.azul, meta: { ...T.azul.meta, game_id: "azul-letni", title: "Azul: Letni Pałac" } };
  const bundle: Bundle = {
    format: "kalkulator-punktow", version: 1, kind: "backup", created_at: "",
    games: [changedAzul, T.wingspanBase, newGame],
    patches: [T.wingspanOceania, T.wingspanEurope, { ...T.critterKitchenFoodTrucks, target_game_id: "nieznana-gra" }],
    matches: [{ ...finished, updated_at: "2099-01-01T00:00:00Z" }, other, { ...finished, match_id: "m2" }],
    players: [{ id: "x", name: "ala", last_used: "" }, { id: "y", name: "Cyd", last_used: "" }],
  };
  it("rozpoznaje nowe, identyczne i konfliktowe elementy (także przy innej kolejności kluczy)", () => {
    const plan = planMerge(bundle, ex);
    const st = (kind: string, id: string) => plan.filter((i) => i.kind === kind && i.id === id).map((i) => i.status);
    assert.deepEqual(st("game", "azul"), ["conflict"]);
    assert.deepEqual(st("game", "wingspan-base"), ["identical"]);
    assert.deepEqual(st("game", "azul-letni"), ["new"]);
    assert.deepEqual(st("patch", "wingspan-exp-oceania"), ["identical"]);
    assert.deepEqual(st("patch", "wingspan-exp-europe"), ["new"]);
    assert.deepEqual(st("match", finished.match_id), ["conflict"]);
    assert.deepEqual(st("match", other.match_id), ["identical"]);
    assert.deepEqual(st("match", "m2"), ["new"]);
    assert.deepEqual(plan.filter((i) => i.kind === "player").map((i) => [i.title, i.status]), [["ala", "identical"], ["Cyd", "new"]]);
    assert.ok(sameJson({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }));
  });
  it("domyślnie: nowe dodaje, duplikaty pomija, konflikty pomija", () => {
    const res = applyMerge(bundle, planMerge(bundle, ex), ex);
    assert.deepEqual(res.games.map((g) => g.meta.game_id), ["azul-letni"]);
    assert.deepEqual(res.patches.map((p) => p.patch_id), ["wingspan-exp-europe"]);
    assert.deepEqual(res.orphans, ["Dodatek: Jadłowózki"]);
    assert.deepEqual(res.matches.map((m) => m.match_id), ["m2"]);
    assert.deepEqual(res.players.map((p) => p.name), ["Cyd"]);
  });
  it("wybór nadpisania: pojedynczo i hurtem; identycznych nie da się nadpisać", () => {
    let plan = planMerge(bundle, ex);
    plan = setDecision(plan, "game", "azul", "overwrite");
    plan = setDecision(plan, "game", "wingspan-base", "overwrite");
    let res = applyMerge(bundle, plan, ex);
    assert.deepEqual(res.games.map((g) => g.meta.title), ["Azul (domowe)", "Azul: Letni Pałac"]);
    plan = setAllConflicts(planMerge(bundle, ex), "overwrite");
    res = applyMerge(bundle, plan, ex);
    assert.equal(res.matches.length, 2, "konflikt partii nadpisany + nowa partia");
    assert.equal(res.summary.overwritten, 2);
    assert.equal(res.summary.added, 4);
  });
  it("nakładka do gry, która przychodzi w tej samej paczce, nie jest sierotą", () => {
    const b: Bundle = { ...bundle, games: [newGame], patches: [{ ...T.wingspanEurope, patch_id: "letni-x", target_game_id: "azul-letni" }], matches: [], players: [] };
    const res = applyMerge(b, planMerge(b, { games: [], patches: [], matches: [], players: [] }), { games: [], patches: [], matches: [], players: [] });
    assert.deepEqual(res.patches.map((p) => p.patch_id), ["letni-x"]);
    assert.deepEqual(res.orphans, []);
  });
  it("kopia z pakietem startowym na drugim urządzeniu z tym samym pakietem: zero konfliktów", () => {
    const b = backupBundle({ games: T.STARTER_GAMES, patches: T.STARTER_PATCHES, matches: [], players: [], settings: {} });
    const { bundle: parsed } = parseBundle(JSON.parse(JSON.stringify(b)));
    // Lokalnie: surowe szablony (np. zapisane przez starszą wersję aplikacji bez domyślnych pól).
    const legacy = T.STARTER_GAMES.map((g) => JSON.parse(JSON.stringify(g, (k, v) => (k === "base_multiplier" && v === 0 ? undefined : v))));
    const plan = planMerge(parsed, { games: legacy, patches: T.STARTER_PATCHES, matches: [], players: [] });
    assert.deepEqual(plan.filter((i) => i.status !== "identical").map((i) => i.id), []);
  });
  it("pełna kopia: eksport → JSON → import → scalenie do pustej bazy daje te same dane", () => {
    const b = backupBundle({ games: [T.azul], patches: [], matches: [finished], players: [{ id: "pl_ala", name: "Ala", last_used: "x" }], settings: { theme: "dark" } });
    const { bundle: parsed } = parseBundle(JSON.parse(JSON.stringify(b)));
    const empty: Existing = { games: [], patches: [], matches: [], players: [] };
    const res = applyMerge(parsed, planMerge(parsed, empty), empty);
    assert.deepEqual(res.games, [T.azul]);
    assert.equal(res.matches.length, 1);
    assert.equal(M.calculate(res.matches[0] as unknown as M.MatchRecord).totals.p0, M.calculate(finished).totals.p0);
  });
});
