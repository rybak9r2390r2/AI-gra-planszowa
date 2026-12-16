import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateMatch, MODULE_NAMES } from "../src/engine/index.ts";
import { MODULE_DOCS } from "../src/ai/contract.ts";
import { buildGamePrompt, buildPatchPrompt, IRON_RULES } from "../src/ai/prompts.ts";
import { AiParseError, extractJson, parseGameResponse, parsePatchResponse, relaxJson, sanitizeAudit } from "../src/ai/parse.ts";
import { FIELDS, formatField, parseField, FieldError } from "../src/ai/fields.ts";
import * as D from "../src/ai/draft.ts";
import { base64Bytes, buildGenerateBody, GeminiError, GeminiProvider, validateAttachments } from "../src/ai/gemini.ts";
import type { FetchLike } from "../src/ai/gemini.ts";
import * as T from "../src/games/templates.ts";
import { stateOf } from "./helpers.ts";

// ---------- przykładowe odpowiedzi AI ----------

const GAME = {
  manifest: {
    meta: { schema_version: "1.0", game_id: "Splendor PL", title: "Splendor", players: { min: "2", max: 4 } },
    rules: { win_condition: "highest", tie_breakers: [{ id: "fewer_cards", label: "Mniej kart rozwoju", direction: "lowest" }] },
    rows: [
      { id: "cards", label: "Karty rozwoju", module: "direct_sum", params: { input_mode: "additive_list" } },
      { id: "nobles", label: "Arystokraci", module: "ratio_multiplier", params: { per: "1", points: "3" } },
      { id: "magic", label: "Coś dziwnego", module: "custom_js", params: { code: "alert(1)" } },
    ],
    manual_bonus: { enabled: true, label: "Korekty ręczne" },
  },
  ai_audit: {
    confidence: 85,
    source_citations: [
      { row_id: "nobles", page: "7", quote: "Każdy arystokrata jest wart 3 punkty prestiżu." },
      { row_id: "nie_ma", quote: "x" },
    ],
    warnings: ["Sprawdź limit 15 pkt."],
    unmapped_rules: "Koniec gry po osiągnięciu 15 pkt.",
  },
};

const PATCH = {
  patch: {
    patch_id: "wingspan-exp-test",
    target_game_id: "wingspan-base",
    type: "expansion",
    title: "Dodatek testowy",
    priority: "20",
    exclusive_group: "",
    operations: {
      add_rows: [
        { after_row_id: "tucked_cards", row: { id: "nectar", label: "Nektar", module: "majority_ranking", params: { rewards: ["5", 2], tie_rule: "split_floor" } } },
        { after_row_id: "brak_takiego", row: { id: "bonus", label: "Premia", module: "boolean_bonus", params: { points: 3 } } },
      ],
      remove_row: ["cached_food", "nie_istnieje"],
      modify_meta: { players: { max: "7" } },
    },
  },
  ai_audit: { confidence: 0.6, source_citations: [{ row_id: "nectar", quote: "Za najwięcej nektaru 5 pkt." }], warnings: [], unmapped_rules: [] },
};

// ---------- prompty ----------

describe("generatory promptów", () => {
  it("prompt gry zawiera 6 reguł, pełny katalog modułów i schemat odpowiedzi", () => {
    const p = buildGamePrompt({ gameName: "Splendor", notes: "Zasada domowa: +1 pkt za ...", hasAttachments: true });
    for (const rule of IRON_RULES) assert.ok(p.includes(rule));
    for (const m of MODULE_NAMES) assert.ok(p.includes(`- ${m} (`), `brak modułu ${m}`);
    assert.ok(p.includes('"manifest": GameManifest'));
    assert.ok(p.includes("ai_audit"));
    assert.ok(p.includes("Gra: Splendor"));
    assert.ok(p.includes("Zasada domowa"));
    assert.ok(p.includes("jest dołączona"));
  });
  it("tryb z wiedzy AI wymusza ostrzeżenie i niską pewność", () => {
    const p = buildGamePrompt({ gameName: "Splendor", fromKnowledge: true });
    assert.ok(p.includes("TRYB Z WIEDZY AI"));
    assert.ok(p.includes("0.6"));
  });
  it("parser różnicowy osadza JSON gry bazowej i id docelowe", () => {
    const p = buildPatchPrompt(T.wingspanBase, { patchName: "Oceania", type: "expansion" });
    const m = /```json\n([\s\S]*?)\n```/.exec(p);
    assert.ok(m, "brak bloku JSON gry bazowej");
    assert.deepEqual(JSON.parse(m![1]), T.wingspanBase);
    assert.ok(p.includes('target_game_id = "wingspan-base"'));
    assert.ok(p.includes('"patch": RulePatch'));
    for (const rule of IRON_RULES) assert.ok(p.includes(rule));
  });
  it("katalog w kontrakcie opisuje dokładnie moduły silnika", () => {
    assert.deepEqual(MODULE_DOCS.map((m) => m.name).sort(), [...MODULE_NAMES].sort());
  });
});

// ---------- wycinanie JSON ----------

describe("extractJson: brudne odpowiedzi", () => {
  const obj = { a: 1, b: [1, 2], s: "tekst z } i ] oraz \" cudzysłowem" };
  const json = JSON.stringify(obj);
  it("czysty JSON i BOM", () => {
    assert.deepEqual(extractJson(json), obj);
    assert.deepEqual(extractJson("\uFEFF" + json), obj);
  });
  it("blok ```json z tekstem przed i po", () => {
    assert.deepEqual(extractJson(`Oto wynik:\n\n\`\`\`json\n${json}\n\`\`\`\n\nPowodzenia!`), obj);
  });
  it("blok ``` bez języka i blok JSON po innym bloku kodu", () => {
    assert.deepEqual(extractJson("```\n" + json + "\n```"), obj);
    assert.deepEqual(extractJson("```js\nconst x = 1;\n```\n```json\n" + json + "\n```"), obj);
  });
  it("JSON w środku zdania bez bloku", () => {
    assert.deepEqual(extractJson(`Proszę: ${json} – to wszystko.`), obj);
  });
  it("komentarze i przecinki na końcu", () => {
    const dirty = `{
      // komentarz
      "a": 1, /* blok */
      "b": [1, 2,],
      "s": "tekst z } i ] oraz \\" cudzysłowem",
    }`;
    assert.deepEqual(extractJson(dirty), obj);
  });
  it("relaxJson nie rusza // i przecinków wewnątrz napisów", () => {
    assert.equal(relaxJson('{"u": "http://x.pl/a,]"}'), '{"u": "http://x.pl/a,]"}');
  });
  it("tablica z jednym obiektem", () => {
    assert.deepEqual(extractJson(`[${json}]`), obj);
  });
  it("błędy: pusto, brak JSON, ucięta odpowiedź", () => {
    assert.throws(() => extractJson("   "), AiParseError);
    assert.throws(() => extractJson("Nie umiem pomóc."), /Nie znaleziono/);
    assert.throws(() => extractJson('```json\n{"manifest": {"meta": {"title": "X"'), /ucięt/);
  });
});

// ---------- odpowiedzi gry i nakładki ----------

describe("parseGameResponse", () => {
  it("sanityzuje brudny manifest i audyt", () => {
    const r = parseGameResponse("```json\n" + JSON.stringify(GAME) + "\n```");
    assert.equal(r.manifest.meta.game_id, "splendor-pl");
    assert.deepEqual(r.manifest.meta.players, { min: 2, max: 4 });
    assert.deepEqual(r.manifest.rows[1].params, { per: 1, points: 3, rounding: "floor" });
    assert.equal(r.manifest.rows[2].module, "direct_sum", "nieznany moduł zamieniony na bezpieczny direct_sum");
    assert.equal("code" in r.manifest.rows[2].params, false);
    assert.ok(r.warnings.some((w) => /custom_js/.test(w)));
    assert.equal(r.audit.confidence, 0.85, "85 (procent) -> 0.85");
    assert.deepEqual(r.audit.source_citations, [{ row_id: "nobles", page: 7, quote: "Każdy arystokrata jest wart 3 punkty prestiżu." }]);
    assert.deepEqual(r.audit.unmapped_rules, ["Koniec gry po osiągnięciu 15 pkt."]);
    assert.equal(r.manifest.manual_bonus.enabled, true);
  });
  it("przyjmuje goły manifest (bez opakowania) i ai_audit wewnątrz", () => {
    const r = parseGameResponse(JSON.stringify({ ...GAME.manifest, ai_audit: { confidence: 0.4 } }));
    assert.equal(r.manifest.rows.length, 3);
    assert.equal(r.audit.confidence, 0.4);
  });
  it("rozpoznaje nakładkę wklejoną jako grę", () => {
    assert.throws(() => parseGameResponse(JSON.stringify(PATCH)), /nakładkę/);
  });
  it("id wierszy poprawione przez sanityzację są przemapowane w remisach i cytatach", () => {
    const r = parseGameResponse(JSON.stringify({
      manifest: {
        meta: { title: "X" },
        rules: { tie_breakers: [{ id: "t", source_row_id: "Coins-Row" }] },
        rows: [{ id: "Coins-Row", label: "Monety", module: "ratio_multiplier", params: { per: 3, points: 1 } }],
      },
      ai_audit: { source_citations: [{ row_id: "Coins-Row", quote: "3 monety = 1 pkt" }] },
    }));
    assert.equal(r.manifest.rows[0].id, "coins_row");
    assert.equal(r.manifest.rules.tie_breakers[0].source_row_id, "coins_row");
    assert.equal(r.audit.source_citations[0].row_id, "coins_row");
  });
  it("manifest z AI daje się od razu policzyć", () => {
    const r = parseGameResponse(JSON.stringify(GAME));
    const res = calculateMatch(stateOf({ a: { cards: [3, 2, 1], nobles: 2 }, b: { cards: [4] } }), r.manifest);
    assert.deepEqual(res.totals, { a: 12, b: 4 });
  });
});

describe("parsePatchResponse", () => {
  it("sanityzuje nakładkę względem gry bazowej", () => {
    const r = parsePatchResponse(JSON.stringify(PATCH), T.wingspanBase);
    assert.equal(r.patch.priority, 20);
    assert.equal(r.patch.exclusive_group, null);
    assert.deepEqual(r.patch.operations.remove_row, ["cached_food"]);
    assert.equal(r.patch.operations.add_rows![1].after_row_id, null, "nieistniejący after_row_id -> na koniec");
    assert.deepEqual(r.patch.operations.add_rows![0].row.params.rewards, [5, 2]);
    assert.deepEqual(r.patch.operations.modify_meta, { players: { max: 7 } });
    assert.ok(r.warnings.some((w) => /nie_istnieje/.test(w)));
    assert.ok(r.warnings.some((w) => /brak_takiego/.test(w)));
    assert.equal(r.audit.source_citations.length, 1);
    assert.deepEqual(r.composed!.rows.map((x) => x.id), ["birds", "bonus_cards", "round_goals", "eggs", "tucked_cards", "nectar", "bonus"]);
    assert.equal(r.composed!.meta.players.max, 7);
  });
  it("wymusza target_game_id gry bazowej", () => {
    const r = parsePatchResponse(JSON.stringify({ ...PATCH.patch, target_game_id: "inna" }), T.wingspanBase);
    assert.equal(r.patch.target_game_id, "wingspan-base");
    assert.ok(r.warnings.some((w) => /target_game_id/.test(w)));
  });
  it("odrzuca cały manifest wklejony jako nakładkę", () => {
    assert.throws(() => parsePatchResponse(JSON.stringify(GAME), T.wingspanBase), /cały manifest/);
  });
  it("replace_row nieistniejącego wiersza jest pomijany", () => {
    const r = parsePatchResponse(JSON.stringify({ operations: { replace_row: [{ row_id: "zzz", row: { label: "x", module: "direct_sum" } }, { row_id: "eggs", row: { label: "Jaja x2", module: "ratio_multiplier", params: { per: 1, points: 2 } } }] } }), T.wingspanBase);
    assert.deepEqual(r.patch.operations.replace_row!.map((x) => x.row_id), ["eggs"]);
    assert.equal(r.patch.operations.replace_row![0].row.id, "eggs");
  });
});

describe("sanitizeAudit", () => {
  it("ogranicza confidence do 0..1 i odrzuca śmieci", () => {
    const ids = new Set(["a"]);
    assert.equal(sanitizeAudit({ confidence: 1.7 }, ids).confidence, 1);
    assert.equal(sanitizeAudit({ confidence: -2 }, ids).confidence, 0);
    assert.equal(sanitizeAudit({ confidence: "wysoka" }, ids).confidence, null);
    assert.deepEqual(sanitizeAudit(null, ids), { confidence: null, source_citations: [], warnings: [], unmapped_rules: [] });
    assert.deepEqual(sanitizeAudit({ warnings: [{ message: "m" }, "", 5] }, ids).warnings, ["m", "5"]);
  });
});

// ---------- pola formularza ----------

describe("pola parametrów", () => {
  it("każdy moduł ma pola, a każde pole ma klucz z katalogu parametrów", () => {
    for (const m of MODULE_NAMES) assert.ok(FIELDS[m].length > 0, m);
  });
  it("tabela progowa: tekst <-> obiekt", () => {
    const k = { type: "table" } as const;
    assert.deepEqual(parseField(k, "1:1, 2: 2; 3→4, 4->7, 5=10"), { "1": 1, "2": 2, "3": 4, "4": 7, "5": 10 });
    assert.equal(formatField(k, { "3": 4, "1": 1 }), "1:1, 3:4");
    assert.throws(() => parseField(k, "1:1, abc"), FieldError);
    assert.deepEqual(parseField(k, "0:-1, 4:2"), { "0": -1, "4": 2 });
  });
  it("nagrody wg liczby graczy", () => {
    const k = { type: "rewards_by_players" } as const;
    const v = parseField(k, "2: 2 | 3+: 3, 1");
    assert.deepEqual(v, { "2": [2], "3+": [3, 1] });
    assert.equal(formatField(k, v), "2: 2 | 3+: 3, 1");
    assert.throws(() => parseField(k, "dwóch: 2"), FieldError);
  });
  it("liczby, listy, rundy, znak", () => {
    assert.equal(parseField({ type: "number" }, "1,5"), 1.5);
    assert.equal(parseField({ type: "number", optional: true }, ""), undefined);
    assert.throws(() => parseField({ type: "number" }, ""), FieldError);
    assert.throws(() => parseField({ type: "number", min: 1 }, "0"), /Minimum/);
    assert.deepEqual(parseField({ type: "numbers" }, "5, 2 0"), [5, 2, 0]);
    assert.deepEqual(parseField({ type: "strings" }, " Koło, Cyrkiel ,"), ["Koło", "Cyrkiel"]);
    assert.equal(parseField({ type: "rounds" }, "dyn"), "dynamic");
    assert.equal(parseField({ type: "rounds" }, "4"), 4);
    assert.throws(() => parseField({ type: "rounds" }, "0"), FieldError);
    assert.equal(parseField({ type: "sign" }, "-1"), -1);
    assert.equal(parseField({ type: "sign" }, "1"), undefined);
  });
});

// ---------- szkic na ekranie weryfikacji ----------

describe("szkic: operacje Ekranu Weryfikacji", () => {
  const fresh = () => {
    const r = parseGameResponse(JSON.stringify(GAME));
    return D.newGameDraft(r.manifest, r.audit, r.warnings);
  };
  it("przesuwanie, usuwanie i dodawanie wierszy bez mutacji", () => {
    const d0 = fresh();
    const d1 = D.moveRow(d0, "rows", 0, 1);
    assert.deepEqual(D.rowsOf(d1, "rows").map((r) => r.id), ["nobles", "cards", "magic"]);
    assert.deepEqual(D.rowsOf(d0, "rows").map((r) => r.id), ["cards", "nobles", "magic"]);
    assert.equal(D.moveRow(d0, "rows", 0, -1), d0, "poza zakresem: bez zmian");
    const d2 = D.removeRow(d1, "rows", 2);
    const d3 = D.addRow(d2, "rows", "boolean_bonus");
    assert.deepEqual(D.rowsOf(d3, "rows").map((r) => r.id), ["nobles", "cards", "nowy_wiersz"]);
    assert.deepEqual(D.rowsOf(d3, "rows")[2].params, { points: 10, exclusive: false });
  });
  it("zmiana modułu resetuje parametry, setParam ustawia i usuwa", () => {
    let d: D.Draft = fresh();
    d = D.changeModule(d, "rows", 2, "tiered_table");
    assert.equal(D.rowsOf(d, "rows")[2].params.mode, "multi_instance");
    d = D.setParam(d, "rows", 2, ["table"], { "1": 2 });
    d = D.setParam(d, "rows", 2, ["overflow_rule"], undefined);
    assert.deepEqual(D.rowsOf(d, "rows")[2].params, { mode: "multi_instance", table: { "1": 2 } });
  });
  it("round_tracker: zmiana podmodułu resetuje jego parametry", () => {
    let d: D.Draft = D.changeModule(fresh(), "rows", 0, "round_tracker");
    d = D.setParam(d, "rows", 0, ["sub_module"], "ratio_multiplier");
    assert.deepEqual(D.rowsOf(d, "rows")[0].params.sub_params, { per: 3, points: 1, rounding: "floor" });
    d = D.setParam(d, "rows", 0, ["sub_params", "per"], 2);
    assert.equal(D.rowsOf(d, "rows")[0].params.sub_params.per, 2);
    d = D.setParam(d, "rows", 0, ["penalty_module"], undefined);
    assert.equal("penalty_params" in D.rowsOf(d, "rows")[0].params, false);
  });
  it("majority: rewards i rewards_by_players wykluczają się", () => {
    let d: D.Draft = D.changeModule(fresh(), "rows", 0, "majority_ranking");
    d = D.setParam(d, "rows", 0, ["rewards_by_players"], { "2": [2] });
    assert.equal("rewards" in D.rowsOf(d, "rows")[0].params, false);
  });
  it("zmiana id wiersza aktualizuje remisy i cytaty; usunięcie wiersza czyści source_row_id", () => {
    let d = D.addTieBreaker(fresh()) as D.GameDraft;
    d = D.updateTieBreaker(d, 1, { source_row_id: "nobles", source_value: "input" });
    d = D.updateRow(d, "rows", 1, { id: "arystokraci" }) as D.GameDraft;
    assert.equal(d.manifest.rules.tie_breakers[1].source_row_id, "arystokraci");
    assert.equal(d.audit.source_citations[0].row_id, "arystokraci");
    d = D.removeRow(d, "rows", 1) as D.GameDraft;
    assert.equal(d.manifest.rules.tie_breakers[1].source_row_id, undefined);
    assert.equal(d.manifest.rules.tie_breakers[1].source_value, undefined);
  });
  it("remisy: przesuwanie, usuwanie, zmiana kierunku", () => {
    let d = D.addTieBreaker(fresh());
    d = D.updateTieBreaker(d, 1, { label: "Monety", direction: "lowest" });
    d = D.moveTieBreaker(d, 1, -1);
    assert.deepEqual(d.manifest.rules.tie_breakers.map((t) => t.label), ["Monety", "Mniej kart rozwoju"]);
    d = D.removeTieBreaker(d, 0);
    assert.equal(d.manifest.rules.tie_breakers.length, 1);
  });
  it("metadane i zasady ogólne", () => {
    let d = D.setMeta(fresh(), { title: "Splendor (PL)", players: { min: 2, max: 5 } });
    d = D.setRules(d, { win_condition: "lowest", global_min_score: 0 });
    d = D.setRules(d, { global_min_score: undefined });
    assert.equal(d.manifest.meta.title, "Splendor (PL)");
    assert.equal(d.manifest.rules.win_condition, "lowest");
    assert.equal("global_min_score" in d.manifest.rules, false);
  });
  it("surowy JSON: zastosowanie poprawionego i błąd składni", () => {
    const d = fresh();
    const json = JSON.parse(D.draftJson(d));
    json.rows = json.rows.slice(0, 1);
    const d2 = D.applyJson(d, JSON.stringify(json));
    assert.equal(D.rowsOf(d2, "rows").length, 1);
    assert.throws(() => D.applyJson(d, "{zły"), /składni/);
  });
  it("finalizacja: sanityzacja i odmowa zapisu gry bez wierszy", () => {
    const fin = D.finalizeDraft(fresh());
    assert.equal(fin.kind, "game");
    const empty = D.newGameDraft({ ...fresh().manifest, rows: [] });
    assert.throws(() => D.finalizeDraft(empty), /co najmniej jeden/);
  });
  it("nakładka: wiersze dodawane, podmieniane, usuwane i podgląd", () => {
    const r = parsePatchResponse(JSON.stringify(PATCH), T.wingspanBase);
    let d: D.Draft = D.newPatchDraft(r.patch, T.wingspanBase, r.audit, r.warnings);
    d = D.addRow(d, "replace_row", "direct_sum", "eggs");
    assert.equal(D.addRow(d, "replace_row", "direct_sum", "eggs"), d, "ten sam wiersz nie jest podmieniany dwa razy");
    d = D.setParam(d, "replace_row", 0, ["points"], 2);
    d = D.toggleRemoveRow(d as D.PatchDraft, "cached_food");
    d = D.setAfterRow(d as D.PatchDraft, 1, "birds");
    d = D.moveRow(d, "add_rows", 0, 1);
    const p = (d as D.PatchDraft).patch;
    assert.deepEqual(p.operations.add_rows!.map((a) => [a.row.id, a.after_row_id]), [["bonus", "birds"], ["nectar", "tucked_cards"]]);
    assert.equal(p.operations.remove_row, undefined);
    const fin = D.finalizeDraft(d);
    assert.equal(fin.kind, "patch");
    if (fin.kind !== "patch") return;
    assert.deepEqual(fin.composed.rows.map((x) => x.id), ["birds", "bonus", "bonus_cards", "round_goals", "eggs", "cached_food", "tucked_cards", "nectar"]);
    assert.equal(fin.composed.rows.find((x) => x.id === "eggs")!.params.points, 2);
    assert.ok(D.previewManifest(d));
  });
});

// ---------- klient Gemini z atrapą fetch ----------

type Call = { url: string; init: Parameters<FetchLike>[1] };
function mockFetch(responses: { status: number; body: unknown }[]): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  let i = 0;
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const r = responses[Math.min(i++, responses.length - 1)];
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)) };
  };
  return { fetch, calls };
}

const ok = (text: string, extra: Record<string, unknown> = {}) => ({
  status: 200,
  body: { candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP", ...extra }] },
});

describe("GeminiProvider (atrapa fetch)", () => {
  const pdf = { mimeType: "application/pdf", data: Buffer.from("%PDF-1.4 test").toString("base64"), name: "instrukcja.pdf" };
  it("wysyła inlineData, prompt, JSON mime type i klucz w nagłówku (nie w URL)", async () => {
    const m = mockFetch([ok(JSON.stringify(GAME))]);
    const g = new GeminiProvider({ apiKey: " KLUCZ ", model: "models/gemini-test", fetch: m.fetch });
    const text = await g.generate({ prompt: "PROMPT", attachments: [pdf] });
    assert.deepEqual(JSON.parse(text), GAME);
    const { url, init } = m.calls[0];
    assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
    assert.equal(url.includes("KLUCZ"), false);
    assert.equal(init.method, "POST");
    assert.equal(init.headers["x-goog-api-key"], "KLUCZ");
    const body = JSON.parse(init.body!);
    assert.deepEqual(body.contents[0].parts[0], { inlineData: { mimeType: "application/pdf", data: pdf.data } });
    assert.deepEqual(body.contents[0].parts[1], { text: "PROMPT" });
    assert.equal(body.generationConfig.responseMimeType, "application/json");
  });
  it("odpowiedź Gemini przechodzi przez parser do manifestu", async () => {
    const m = mockFetch([ok("```json\n" + JSON.stringify(GAME) + "\n```")]);
    const g = new GeminiProvider({ apiKey: "k", fetch: m.fetch });
    const r = parseGameResponse(await g.generate({ prompt: buildGamePrompt() }));
    assert.equal(r.manifest.meta.title, "Splendor");
  });
  it("skleja wiele części i pomija części z myśleniem modelu", async () => {
    const m = mockFetch([{ status: 200, body: { candidates: [{ content: { parts: [{ text: "rozważam…", thought: true }, { text: '{"a":' }, { text: "1}" }] } }] } }]);
    const g = new GeminiProvider({ apiKey: "k", fetch: m.fetch });
    assert.equal(await g.generate({ prompt: "x" }), '{"a":1}');
  });
  it("mapuje błędy HTTP na czytelne rodzaje", async () => {
    const cases: [number, unknown, string][] = [
      [400, { error: { message: "API key not valid. Please pass a valid API key." } }, "auth"],
      [403, { error: { message: "Permission denied" } }, "auth"],
      [429, { error: { message: "Resource exhausted" } }, "quota"],
      [404, { error: { message: "models/x is not found" } }, "bad_request"],
      [503, "Service Unavailable", "server"],
    ];
    for (const [status, body, kind] of cases) {
      const g = new GeminiProvider({ apiKey: "k", fetch: mockFetch([{ status, body }]).fetch });
      await assert.rejects(g.generate({ prompt: "x" }), (e: unknown) => e instanceof GeminiError && e.kind === kind && e.status === status);
    }
  });
  it("blokady, pusta odpowiedź, sieć i przerwanie", async () => {
    const g1 = new GeminiProvider({ apiKey: "k", fetch: mockFetch([{ status: 200, body: { promptFeedback: { blockReason: "SAFETY" } } }]).fetch });
    await assert.rejects(g1.generate({ prompt: "x" }), (e: any) => e.kind === "blocked");
    const g2 = new GeminiProvider({ apiKey: "k", fetch: mockFetch([{ status: 200, body: { candidates: [{ finishReason: "SAFETY" }] } }]).fetch });
    await assert.rejects(g2.generate({ prompt: "x" }), (e: any) => e.kind === "blocked");
    const g3 = new GeminiProvider({ apiKey: "k", fetch: mockFetch([{ status: 200, body: { candidates: [] } }]).fetch });
    await assert.rejects(g3.generate({ prompt: "x" }), (e: any) => e.kind === "empty");
    const g4 = new GeminiProvider({ apiKey: "k", fetch: async () => { throw new TypeError("Failed to fetch"); } });
    await assert.rejects(g4.generate({ prompt: "x" }), (e: any) => e.kind === "network");
    const g5 = new GeminiProvider({ apiKey: "k", fetch: async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); } });
    await assert.rejects(g5.generate({ prompt: "x" }), (e: any) => e.kind === "aborted");
  });
  it("ucięta odpowiedź (MAX_TOKENS) trafia do parsera, który zgłasza ucięcie", async () => {
    const g = new GeminiProvider({ apiKey: "k", fetch: mockFetch([ok('```json\n{"manifest": {"meta":', { finishReason: "MAX_TOKENS" })]).fetch });
    await assert.rejects(async () => parseGameResponse(await g.generate({ prompt: "x" })), /ucięt/);
  });
  it("odrzuca zbyt duże i nieobsługiwane pliki przed wysłaniem", async () => {
    const m = mockFetch([ok("{}")]);
    const g = new GeminiProvider({ apiKey: "k", fetch: m.fetch });
    const big = { mimeType: "application/pdf", data: "A".repeat(28 * 1024 * 1024), name: "duzy.pdf" };
    await assert.rejects(g.generate({ prompt: "x", attachments: [big] }), /limit/);
    assert.equal(m.calls.length, 0, "nic nie wysłano");
    assert.match(validateAttachments([{ mimeType: "application/zip", data: "AA==", name: "a.zip" }])[0], /nieobsługiwany/);
    assert.equal(validateAttachments([{ mimeType: "image/jpeg", data: "AA==" }]).length, 0);
  });
  it("lista modeli: tylko modele Gemini z generateContent", async () => {
    const m = mockFetch([{ status: 200, body: { models: [
      { name: "models/gemini-b", supportedGenerationMethods: ["generateContent", "countTokens"] },
      { name: "models/gemini-a", supportedGenerationMethods: ["generateContent"] },
      { name: "models/embedding-001", supportedGenerationMethods: ["embedContent"] },
    ] } }]);
    const g = new GeminiProvider({ apiKey: "k", fetch: m.fetch });
    assert.deepEqual(await g.listModels(), ["gemini-a", "gemini-b"]);
    assert.equal(m.calls[0].init.method, "GET");
    assert.equal(m.calls[0].init.body, undefined);
  });
  it("walidacja konfiguracji i pomocnicze", () => {
    assert.throws(() => new GeminiProvider({ apiKey: "  ", fetch: mockFetch([]).fetch }), /Brak klucza/);
    assert.throws(() => new GeminiProvider({ apiKey: "k", model: "../../evil?x=1", fetch: mockFetch([]).fetch }), /Nieprawidłowa nazwa/);
    assert.equal(base64Bytes(Buffer.from("abcd").toString("base64")), 4);
    assert.equal(base64Bytes(Buffer.from("abcde").toString("base64")), 5);
    assert.equal(buildGenerateBody({ prompt: "p" }).contents instanceof Array, true);
  });
});

describe("oszczędny tryb Gemini (thinkingConfig)", async () => {
  const { thinkingLadder, resetThinkingCache } = await import("../src/ai/gemini.ts");
  const body = (c: Call) => JSON.parse(c.init.body!).generationConfig.thinkingConfig;
  it("drabinka konfiguracji zależy od rodziny modelu", () => {
    assert.deepEqual(thinkingLadder("gemini-2.5-flash"), [{ thinkingBudget: 0 }, null]);
    assert.deepEqual(thinkingLadder("gemini-2.5-flash-lite"), [{ thinkingBudget: 0 }, null]);
    assert.deepEqual(thinkingLadder("gemini-2.5-pro"), [{ thinkingBudget: 128 }, null]);
    assert.deepEqual(thinkingLadder("gemini-flash-latest"), [{ thinkingLevel: "minimal" }, { thinkingLevel: "low" }, null]);
    assert.deepEqual(thinkingLadder("gemini-3.6-flash"), [{ thinkingLevel: "minimal" }, { thinkingLevel: "low" }, null]);
    assert.deepEqual(thinkingLadder("gemini-3.1-pro"), [{ thinkingLevel: "low" }, null]);
  });
  it("domyślnie włączony: wysyła thinkingConfig", async () => {
    resetThinkingCache();
    const m = mockFetch([ok("{}")]);
    await new GeminiProvider({ apiKey: "k", model: "gemini-2.5-flash", fetch: m.fetch }).generate({ prompt: "x" });
    assert.deepEqual(body(m.calls[0]), { thinkingBudget: 0 });
  });
  it("wyłączony: brak thinkingConfig", async () => {
    const m = mockFetch([ok("{}")]);
    await new GeminiProvider({ apiKey: "k", model: "gemini-2.5-flash", fetch: m.fetch, economy: false }).generate({ prompt: "x" });
    assert.equal(body(m.calls[0]), undefined);
  });
  it("model odrzuca 'minimal': próbuje 'low' i zapamiętuje wynik dla kolejnych zapytań", async () => {
    resetThinkingCache();
    const reject = { status: 400, body: { error: { message: "Thinking level MINIMAL is not supported for this model." } } };
    const m = mockFetch([reject, ok("{}"), ok("{}")]);
    const g = new GeminiProvider({ apiKey: "k", model: "gemini-3.8-flash", fetch: m.fetch });
    await g.generate({ prompt: "x" });
    assert.deepEqual(m.calls.map(body), [{ thinkingLevel: "minimal" }, { thinkingLevel: "low" }]);
    assert.deepEqual(g.lastThinking, { thinkingLevel: "low" });
    await g.generate({ prompt: "y" });
    assert.deepEqual(body(m.calls[2]), { thinkingLevel: "low" }, "bez ponownej próby z minimal");
  });
  it("gdy żadne ustawienie nie przejdzie, ostatnia próba jest bez thinkingConfig", async () => {
    resetThinkingCache();
    const reject = { status: 400, body: { error: { message: "thinking_budget is not supported" } } };
    const m = mockFetch([reject, ok("{}")]);
    await new GeminiProvider({ apiKey: "k", model: "gemini-2.5-flash", fetch: m.fetch }).generate({ prompt: "x" });
    assert.deepEqual(m.calls.map(body), [{ thinkingBudget: 0 }, undefined]);
  });
  it("inne błędy 400 nie wywołują ponownych prób", async () => {
    resetThinkingCache();
    const m = mockFetch([{ status: 400, body: { error: { message: "Invalid JSON payload" } } }]);
    await assert.rejects(new GeminiProvider({ apiKey: "k", model: "gemini-2.5-flash", fetch: m.fetch }).generate({ prompt: "x" }));
    assert.equal(m.calls.length, 1);
  });
});
