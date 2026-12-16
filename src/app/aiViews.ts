// Widoki Etapu 3: import przez AI, Ekran Weryfikacji Przełączników, zarządzanie szablonami.
import { MODULE_NAMES } from "../engine/index.ts";
import type { ModuleName, Row, TieBreaker } from "../engine/index.ts";
import { MODULE_DOCS, MODULE_LABELS } from "../ai/contract.ts";
import * as D from "../ai/draft.ts";
import { FIELDS, FieldError, formatField, parseField, SUB_PARAMS_KEY } from "../ai/fields.ts";
import type { FieldDef } from "../ai/fields.ts";
import { LIMITS } from "../ai/gemini.ts";
import type { App } from "./main.ts";
import { h } from "./dom.ts";
import { playersLabel } from "./format.ts";

function topbar(app: App, title: string, back: string): HTMLElement {
  return h("header", { class: "topbar" }, h("a", { class: "btn ghost", href: back, "aria-label": "Wstecz" }, "←"), h("h1", null, title));
}

function field(label: string, control: HTMLElement, help?: string, error?: string): HTMLElement {
  return h(
    "label",
    { class: `field ${error ? "invalid" : ""}` },
    h("span", { class: "field-label" }, label),
    control,
    error ? h("span", { class: "error small" }, error) : help ? h("span", { class: "muted tiny" }, help) : null,
  );
}

function textInput(value: string, onCommit: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
  return h("input", { type: "text", value, onchange: (e: Event) => onCommit((e.target as HTMLInputElement).value), ...attrs });
}

function select(value: string, options: [string, string][], onChange: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLSelectElement {
  return h(
    "select",
    { onchange: (e: Event) => onChange((e.target as HTMLSelectElement).value), ...attrs },
    options.map(([v, l]) => h("option", { value: v, selected: v === value }, l)),
  );
}

function checkbox(value: boolean, onChange: (v: boolean) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
  return h("input", { type: "checkbox", class: "switch", checked: value, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked), ...attrs });
}

// ======================= Import =======================

/** Odświeża widoczny prompt bez przerysowania ekranu (pola tekstowe nie tracą fokusu). */
function refreshPrompt(app: App): void {
  const area = document.querySelector<HTMLTextAreaElement>('[data-testid="prompt"]');
  if (area) area.value = app.currentPrompt();
}

export function importView(app: App): HTMLElement {
  const st = app.ui.ai;
  const base = st.base;
  const isPatch = !!base;
  const rerender = () => app.render();
  const modeSwitch = h(
    "div",
    { class: "seg-switch", role: "tablist" },
    (
      [
        ["paste", "Kopiuj / Wklej"],
        ["gemini", "Gemini (własny klucz)"],
      ] as const
    ).map(([m, l]) =>
      h("button", { type: "button", role: "tab", class: `seg ${st.mode === m ? "on" : ""}`, "aria-selected": String(st.mode === m), onclick: () => ((st.mode = m), rerender()) }, l),
    ),
  );

  const common = [
    isPatch
      ? [
          field("Nazwa dodatku / wariantu", h("input", { type: "text", value: st.patchName, placeholder: "np. Dodatek: Oceania", "data-testid": "patch-name", oninput: (e: Event) => ((st.patchName = (e.target as HTMLInputElement).value), refreshPrompt(app)) })),
          field(
            "Rodzaj",
            select(st.patchType, [["expansion", "Dodatek"], ["variant", "Wariant zasad"], ["solo", "Tryb solo"]], (v) => ((st.patchType = v as typeof st.patchType), refreshPrompt(app)), { "data-testid": "patch-type" }),
          ),
        ]
      : field("Nazwa gry", h("input", { type: "text", value: st.gameName, placeholder: "np. Splendor", "data-testid": "game-name", oninput: (e: Event) => ((st.gameName = (e.target as HTMLInputElement).value), refreshPrompt(app)) })),
    field(
      "Tekst zasad lub zasady domowe (opcjonalnie)",
      h("textarea", { rows: 4, value: st.notes, placeholder: "Wklej fragment instrukcji o punktacji albo opisz zasady domowe.", oninput: (e: Event) => ((st.notes = (e.target as HTMLTextAreaElement).value), refreshPrompt(app)) }),
    ),
    isPatch
      ? null
      : h("label", { class: "setting" }, h("span", null, "Brak instrukcji: niech AI skorzysta z własnej wiedzy (wymaga weryfikacji)"), checkbox(st.fromKnowledge, (v) => ((st.fromKnowledge = v), rerender()))),
  ];

  return h(
    "main",
    { class: "page" },
    topbar(app, isPatch ? `Nakładka: ${base!.meta.title}` : "Nowa gra z instrukcji", isPatch ? `#/game/${encodeURIComponent(base!.meta.game_id)}` : "#/"),
    h(
      "p",
      { class: "muted small" },
      "AI czyta instrukcję tylko raz i zwraca listę przełączników. Punkty zawsze liczy lokalny silnik. Wynik sprawdzisz na Ekranie Weryfikacji.",
    ),
    modeSwitch,
    common,
    st.mode === "paste" ? pastePanel(app) : geminiPanel(app),
    st.error ? h("p", { class: "error", role: "alert", "data-testid": "ai-error" }, st.error) : null,
  );
}

function pastePanel(app: App): HTMLElement {
  const st = app.ui.ai;
  // Prompt liczony w chwili użycia: pola nazwy i notatek nie przerysowują ekranu przy każdym znaku.
  const promptArea = h("textarea", { class: "mono", rows: 6, readonly: true, value: app.currentPrompt(), "data-testid": "prompt" });
  return h(
    "section",
    null,
    h("h2", null, "1. Skopiuj prompt do dowolnego czatu AI"),
    h("label", { class: "setting" }, h("span", null, "Dołączę w czacie PDF lub zdjęcia stron z punktacją"), checkbox(st.attachInChat, (v) => ((st.attachInChat = v), app.render()))),
    h(
      "button",
      {
        type: "button",
        class: "btn wide",
        "data-testid": "copy-prompt",
        onclick: async () => {
          const prompt = app.currentPrompt();
          promptArea.value = prompt;
          try {
            await navigator.clipboard.writeText(prompt);
            app.toast("Prompt skopiowany. Wklej go w czacie AI razem z instrukcją.");
          } catch {
            promptArea.select();
            app.toast("Zaznaczyłem prompt: skopiuj go ręcznie (Ctrl+C / Kopiuj).");
          }
        },
      },
      "📋 Kopiuj prompt",
    ),
    h("details", null, h("summary", { class: "muted small" }, "Pokaż prompt"), promptArea),
    h("h2", null, "2. Wklej odpowiedź AI"),
    h("textarea", {
      class: "mono",
      rows: 8,
      value: st.response,
      placeholder: "Wklej całą odpowiedź (może zawierać ```json … ```).",
      "data-testid": "response",
      oninput: (e: Event) => (st.response = (e.target as HTMLTextAreaElement).value),
    }),
    h("div", { class: "sticky-actions" }, h("button", { type: "button", class: "btn accent wide", "data-testid": "parse", onclick: () => app.parsePasted() }, "Analizuj odpowiedź →")),
  );
}

function geminiPanel(app: App): HTMLElement {
  const st = app.ui.ai;
  const ai = app.aiSettings;
  const hasKey = !!ai.gemini_api_key;
  const keyForm = h(
    "section",
    { class: "card" },
    h("h2", null, "Klucz API Gemini"),
    h(
      "p",
      { class: "muted small" },
      "Klucz zostaje tylko na tym urządzeniu (IndexedDB) i nigdy nie trafia do eksportów. Zapytania idą bezpośrednio z przeglądarki do Google. Klucz utworzysz w Google AI Studio.",
    ),
    field(
      "Klucz API",
      h("input", {
        type: "password",
        autocomplete: "off",
        value: st.keyInput || (hasKey ? "••••••••" + ai.gemini_api_key.slice(-4) : ""),
        placeholder: "AIza…",
        "data-testid": "api-key",
        onfocus: (e: Event) => {
          if (!st.keyInput && hasKey) (e.target as HTMLInputElement).value = "";
        },
        oninput: (e: Event) => (st.keyInput = (e.target as HTMLInputElement).value.trim()),
      }),
    ),
    field(
      "Model",
      h("input", {
        type: "text",
        value: ai.gemini_model,
        list: "gemini-models",
        "data-testid": "model",
        onchange: (e: Event) => app.saveAiSettings({ ...app.aiSettings, gemini_model: (e.target as HTMLInputElement).value.trim() || "gemini-flash-latest" }),
      }),
      "Domyślnie „gemini-flash-latest” (alias najnowszego modelu Flash).",
    ),
    h("datalist", { id: "gemini-models" }, st.models.map((m) => h("option", { value: m }))),
    h(
      "label",
      { class: "setting" },
      h(
        "span",
        null,
        "Oszczędny tryb (wyłącz myślenie modelu)",
        h("span", { class: "muted tiny", style: "display:block" }, "Tańsze i szybsze. Wyłącz tylko dla bardzo zagmatwanych instrukcji."),
      ),
      checkbox(ai.economy_mode, (v) => app.saveAiSettings({ ...app.aiSettings, economy_mode: v }), { "data-testid": "economy" }),
    ),
    h(
      "div",
      { class: "row-actions" },
      h("button", { type: "button", class: "btn", "data-testid": "save-key", onclick: () => app.saveApiKey() }, "Zapisz klucz"),
      hasKey ? h("button", { type: "button", class: "btn", onclick: () => app.checkGemini() }, "Sprawdź i pobierz modele") : null,
      hasKey ? h("button", { type: "button", class: "btn ghost", onclick: () => app.forgetApiKey() }, "Usuń klucz") : null,
    ),
  );

  return h(
    "section",
    null,
    keyForm,
    h("h2", null, "Instrukcja"),
    h(
      "label",
      { class: "file-drop" },
      h("input", {
        type: "file",
        multiple: true,
        accept: "application/pdf,image/*",
        "data-testid": "files",
        onchange: (e: Event) => {
          st.files = [...st.files, ...Array.from((e.target as HTMLInputElement).files ?? [])].slice(0, LIMITS.maxFiles);
          app.render();
        },
      }),
      h("span", null, "📄 Dodaj PDF instrukcji lub 📷 zdjęcia stron z punktacją"),
      h("span", { class: "muted tiny" }, `PDF do ${LIMITS.pdfBytes / 1048576} MB, do ${LIMITS.maxFiles} plików. Zdjęcia są zmniejszane przed wysłaniem.`),
    ),
    st.files.length
      ? h(
          "div",
          { class: "chips" },
          st.files.map((f, i) =>
            h("button", { type: "button", class: "chip", title: "Usuń", onclick: () => (st.files.splice(i, 1), app.render()) }, `${f.name} (${(f.size / 1048576).toFixed(1)} MB) ✕`),
          ),
        )
      : null,
    h(
      "div",
      { class: "sticky-actions" },
      st.busy
        ? [h("span", { class: "spinner", role: "status" }, "Gemini czyta instrukcję…"), h("button", { type: "button", class: "btn", onclick: () => app.abortGemini() }, "Przerwij")]
        : h(
            "button",
            { type: "button", class: "btn accent wide", "data-testid": "run-gemini", disabled: !hasKey, onclick: () => app.runGemini() },
            hasKey ? "✨ Analizuj z Gemini" : "Najpierw zapisz klucz API",
          ),
    ),
  );
}

// ======================= Ekran Weryfikacji =======================

export function reviewView(app: App): HTMLElement {
  const d = app.ui.draft!;
  const set = (next: D.Draft) => app.setDraft(next);
  const preview = D.previewManifest(d);
  const title = d.kind === "game" ? d.manifest.meta.title : `${d.patch.title} → ${d.base.meta.title}`;
  return h(
    "main",
    { class: "page review" },
    topbar(app, d.editing_id ? `Edycja: ${title}` : "Weryfikacja", "#/"),
    auditPanel(d),
    d.kind === "game" ? gameMetaCard(app, d, set) : patchMetaCard(app, d, set),
    d.kind === "game"
      ? [
          h("h2", null, `Wiersze punktacji (${d.manifest.rows.length})`),
          d.manifest.rows.map((r, i) => rowCard(app, d, "rows", r, i, set)),
          addRowBar(d, "rows", set),
          tieBreakerCard(app, d, set),
        ]
      : patchRowsSection(app, d, set),
    preview
      ? h(
          "details",
          { class: "card" },
          h("summary", null, `Podgląd arkusza (${preview.rows.length} wierszy, ${playersLabel(preview.meta.players.min, preview.meta.players.max)})`),
          h("ol", { class: "preview-rows" }, preview.rows.map((r) => h("li", null, r.label, h("span", { class: "muted small" }, ` · ${MODULE_LABELS[r.module]}`)))),
        )
      : h("p", { class: "error" }, "Nie da się złożyć podglądu: sprawdź odwołania do wierszy."),
    rawJsonCard(app, d),
    app.ui.reviewError ? h("p", { class: "error", role: "alert", "data-testid": "review-error" }, app.ui.reviewError) : null,
    h(
      "div",
      { class: "sticky-actions" },
      h("button", { type: "button", class: "btn ghost", onclick: () => app.discardDraft() }, "Odrzuć"),
      h("button", { type: "button", class: "btn accent wide", "data-testid": "save-draft", onclick: () => app.saveDraftToLibrary() }, "✓ Zapisz w bibliotece"),
    ),
  );
}

function auditPanel(d: D.Draft): HTMLElement {
  const a = d.audit;
  const pct = a.confidence === null ? null : Math.round(a.confidence * 100);
  const level = pct === null ? "unknown" : pct >= 80 ? "high" : pct >= 50 ? "mid" : "low";
  const fixes = d.warnings;
  return h(
    "section",
    { class: `card audit ${level}`, "data-testid": "audit" },
    d.source === "ai"
      ? h(
          "div",
          { class: "confidence" },
          h("span", null, "Pewność AI: ", h("b", { "data-testid": "confidence" }, pct === null ? "brak danych" : `${pct}%`)),
          h("div", { class: "bar" }, h("div", { class: "fill", style: `width:${pct ?? 0}%` })),
        )
      : null,
    a.warnings.length ? h("div", null, h("b", null, "⚠️ Do sprawdzenia:"), h("ul", null, a.warnings.map((w) => h("li", null, w)))) : null,
    a.unmapped_rules.length
      ? h(
          "div",
          { "data-testid": "unmapped" },
          h("b", null, "🧩 Zasady poza katalogiem modułów:"),
          h("ul", null, a.unmapped_rules.map((w) => h("li", null, w))),
          h("div", { class: "muted small" }, "Doliczysz je przy stole w „Korektach ręcznych” albo dodasz wiersz poniżej."),
        )
      : null,
    fixes.length
      ? h("details", null, h("summary", { class: "small" }, `🔧 Automatyczne poprawki walidatora (${fixes.length})`), h("ul", { class: "small" }, fixes.map((w) => h("li", null, w))))
      : null,
    d.source === "ai" && !a.warnings.length && !a.unmapped_rules.length && !fixes.length ? h("div", { class: "small" }, "✓ Brak ostrzeżeń. Rzuć okiem na wiersze i zapisz.") : null,
  );
}

function gameMetaCard(app: App, d: D.GameDraft, set: (x: D.Draft) => void): HTMLElement {
  const m = d.manifest.meta;
  const r = d.manifest.rules;
  const numCommit = (key: string, apply: (n: number | undefined) => void, optional = true) => (v: string) => {
    try {
      app.ui.fieldErrors[key] = "";
      apply(parseField({ type: "number", optional }, v) as number | undefined);
    } catch (e) {
      app.ui.fieldErrors[key] = (e as Error).message;
      app.render();
    }
  };
  return h(
    "section",
    { class: "card" },
    h("h2", null, "Gra i zasady ogólne"),
    field("Tytuł", textInput(m.title, (v) => set(D.setMeta(d, { title: v.trim() || m.title })), { "data-testid": "meta-title" })),
    h(
      "div",
      { class: "grid2" },
      field(
        "Identyfikator",
        textInput(m.game_id, (v) => set(D.setMeta(d, { game_id: v.trim() || m.game_id })), { readonly: !!d.editing_id }),
        d.editing_id ? "Nie zmienia się przy edycji (wiążą się z nim nakładki)." : "Małe litery i myślniki.",
      ),
      field("Tytuł oryginalny", textInput(m.original_title ?? "", (v) => set(D.setMeta(d, { original_title: v.trim() || undefined })))),
      field("Min. graczy", textInput(String(m.players.min), numCommit("pmin", (n) => set(D.setMeta(d, { players: { ...m.players, min: Math.max(1, Math.floor(n ?? 1)) } })), false), { inputmode: "numeric" }), undefined, app.ui.fieldErrors.pmin),
      field("Maks. graczy", textInput(String(m.players.max), numCommit("pmax", (n) => set(D.setMeta(d, { players: { ...m.players, max: Math.max(1, Math.floor(n ?? 1)) } })), false), { inputmode: "numeric" }), undefined, app.ui.fieldErrors.pmax),
      field("Wygrywa", select(r.win_condition, [["highest", "najwyższy wynik"], ["lowest", "najniższy wynik"]], (v) => set(D.setRules(d, { win_condition: v as "highest" | "lowest" })))),
      field("Wynik nie mniejszy niż", textInput(r.global_min_score === undefined ? "" : String(r.global_min_score), numCommit("gmin", (n) => set(D.setRules(d, { global_min_score: n })))), "Puste = bez limitu", app.ui.fieldErrors.gmin),
    ),
    field("Notatki o źródle", h("textarea", { rows: 2, value: m.source_notes ?? "", onchange: (e: Event) => set(D.setMeta(d, { source_notes: (e.target as HTMLTextAreaElement).value.trim() || undefined })) })),
  );
}

function tieBreakerCard(app: App, d: D.GameDraft, set: (x: D.Draft) => void): HTMLElement {
  const rows: [string, string][] = [["", "(gracze wpisują przy remisie)"], ...d.manifest.rows.map((r): [string, string] => [r.id, `z wiersza: ${r.label}`])];
  const list = d.manifest.rules.tie_breakers;
  return h(
    "section",
    { class: "card" },
    h("h2", null, "Rozstrzyganie remisów"),
    list.length === 0 ? h("p", { class: "muted small" }, "Brak kryteriów: remis oznacza wspólne miejsce.") : null,
    list.map((tb: TieBreaker, i) =>
      h(
        "div",
        { class: "tb-row", "data-tb-index": String(i) },
        h("b", null, `${i + 1}.`),
        textInput(tb.label, (v) => set(D.updateTieBreaker(d, i, { label: v.trim() || tb.label })), { "aria-label": "Nazwa kryterium" }),
        select(tb.direction, [["highest", "więcej = lepiej"], ["lowest", "mniej = lepiej"]], (v) => set(D.updateTieBreaker(d, i, { direction: v as "highest" | "lowest" }))),
        select(tb.source_row_id ?? "", rows, (v) => set(D.updateTieBreaker(d, i, { source_row_id: v || undefined })), { "aria-label": "Źródło" }),
        tb.source_row_id
          ? select(tb.source_value ?? "points", [["points", "punkty wiersza"], ["input", "wpisana liczba"], ["input_count", "liczba wpisów"]], (v) => set(D.updateTieBreaker(d, i, { source_value: v as TieBreaker["source_value"] })))
          : null,
        h("span", { class: "row-tools" }, iconBtn("↑", "W górę", () => set(D.moveTieBreaker(d, i, -1)), i === 0), iconBtn("↓", "W dół", () => set(D.moveTieBreaker(d, i, 1)), i === list.length - 1), iconBtn("✕", "Usuń kryterium", () => set(D.removeTieBreaker(d, i)))),
      ),
    ),
    h("button", { type: "button", class: "btn", onclick: () => set(D.addTieBreaker(d)) }, "+ Dodaj kryterium remisu"),
  );
}

function iconBtn(label: string, title: string, onclick: () => void, disabled = false): HTMLButtonElement {
  return h("button", { type: "button", class: "btn ghost icon", title, "aria-label": title, disabled, onclick }, label);
}

const MODULE_OPTIONS: [string, string][] = MODULE_DOCS.map((m) => [m.name, m.label]);

function rowCard(app: App, d: D.Draft, list: D.RowList, row: Row, i: number, set: (x: D.Draft) => void, extra?: Node | null, locked?: boolean): HTMLElement {
  const rows = D.rowsOf(d, list);
  const cites = D.citationsFor(d, row.id);
  const keyBase = `${list}.${i}`;
  return h(
    "section",
    { class: "card row-card", "data-row": row.id },
    h(
      "div",
      { class: "row-head" },
      h("span", { class: "row-no" }, String(i + 1)),
      textInput(row.label, (v) => set(D.updateRow(d, list, i, { label: v.trim() || row.label })), { "aria-label": "Nazwa wiersza", class: "row-label", "data-testid": "row-label" }),
      h(
        "span",
        { class: "row-tools" },
        iconBtn("↑", "W górę", () => set(D.moveRow(d, list, i, -1)), i === 0),
        iconBtn("↓", "W dół", () => set(D.moveRow(d, list, i, 1)), i === rows.length - 1),
        iconBtn("✕", "Usuń wiersz", () => set(D.removeRow(d, list, i))),
      ),
    ),
    extra ?? null,
    field("Moduł", select(row.module, MODULE_OPTIONS, (v) => set(D.changeModule(d, list, i, v as ModuleName)), { "data-testid": "row-module" }), MODULE_DOCS.find((m) => m.name === row.module)?.use),
    h("div", { class: "params" }, paramFields(app, d, list, i, row.module, row.params, [], keyBase, set)),
    cites.length
      ? h("div", { class: "citations" }, cites.map((c) => h("blockquote", null, c.page ? h("b", null, `str. ${c.page}: `) : null, `„${c.quote}”`)))
      : null,
    h(
      "details",
      { class: "row-more" },
      h("summary", { class: "muted small" }, "Podpowiedź, grupa, identyfikator"),
      field("Podpowiedź przy stole", textInput(row.hint ?? "", (v) => set(D.updateRow(d, list, i, { hint: v })))),
      field("Grupa (sekcja)", textInput(row.group ?? "", (v) => set(D.updateRow(d, list, i, { group: v })))),
      field(
        "Identyfikator",
        textInput(row.id, (v) => {
          const id = v.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
          if (!id || id === row.id) return app.render();
          if (D.allRowIds(d).has(id)) {
            app.ui.fieldErrors[`${keyBase}.id`] = `Identyfikator „${id}” jest już zajęty.`;
            return app.render();
          }
          app.ui.fieldErrors[`${keyBase}.id`] = "";
          set(D.updateRow(d, list, i, { id }));
        }, { readonly: !!locked }),
        locked ? "Podmieniany wiersz zachowuje identyfikator." : "Używany w remisach i nakładkach.",
        app.ui.fieldErrors[`${keyBase}.id`],
      ),
    ),
  );
}

function paramFields(app: App, d: D.Draft, list: D.RowList, i: number, module: ModuleName, params: Record<string, any>, path: string[], keyBase: string, set: (x: D.Draft) => void): HTMLElement[] {
  return FIELDS[module]
    .filter((f) => !f.when || f.when(params))
    .map((f) => paramField(app, d, list, i, f, params, path, keyBase, set));
}

function paramField(app: App, d: D.Draft, list: D.RowList, i: number, f: FieldDef, params: Record<string, any>, path: string[], keyBase: string, set: (x: D.Draft) => void): HTMLElement {
  const key = `${keyBase}.${[...path, f.key].join(".")}`;
  const setP = (v: unknown) => set(D.setParam(d, list, i, [...path, f.key], v));
  const value = params[f.key];
  const k = f.kind;
  switch (k.type) {
    case "select":
      return field(f.label, select(String(value ?? k.options[0][0]), k.options, setP), f.help);
    case "sign":
      return field(f.label, select(value === -1 ? "-1" : "1", [["1", "+ dodaje punkty"], ["-1", "− odejmuje (kara)"]], (v) => setP(parseField(k, v))), f.help);
    case "checkbox":
      return h("label", { class: "setting small" }, h("span", null, f.label), checkbox(value === true || (typeof value === "number" && value > 0), (v) => setP(v || undefined)));
    case "module": {
      const isPenalty = f.key === "penalty_module";
      const options: [string, string][] = [...(isPenalty ? [["", "(brak)"] as [string, string]] : []), ...MODULE_OPTIONS.filter(([m]) => m !== "round_tracker")];
      const current = (value as string | undefined) ?? (isPenalty ? "" : "direct_sum");
      const sub = SUB_PARAMS_KEY[f.key];
      return h(
        "div",
        { class: "sub-module" },
        field(f.label, select(current, options, (v) => setP(v || undefined))),
        current && MODULE_NAMES.includes(current as ModuleName)
          ? h("div", { class: "params nested" }, paramFields(app, d, list, i, current as ModuleName, params[sub] ?? {}, [...path, sub], keyBase, set))
          : null,
      );
    }
    default: {
      const input = textInput(formatField(k, value), (text) => {
        try {
          app.ui.fieldErrors[key] = "";
          setP(parseField(k, text));
        } catch (e) {
          if (!(e instanceof FieldError)) throw e;
          app.ui.fieldErrors[key] = e.message;
          app.render();
        }
      }, { "data-param": [...path, f.key].join("."), inputmode: k.type === "number" ? "decimal" : undefined });
      return field(f.label, input, f.help, app.ui.fieldErrors[key]);
    }
  }
}

function addRowBar(d: D.Draft, list: D.RowList, set: (x: D.Draft) => void): HTMLElement {
  return h(
    "div",
    { class: "add-row" },
    h("span", { class: "muted small" }, "+ Dodaj wiersz:"),
    MODULE_DOCS.filter((m) => m.name !== "penalty_and_caps").map((m) =>
      h("button", { type: "button", class: "chip", "data-add-module": m.name, onclick: () => set(D.addRow(d, list, m.name)) }, m.label),
    ),
  );
}

// ---------- nakładka ----------

function patchMetaCard(app: App, d: D.PatchDraft, set: (x: D.Draft) => void): HTMLElement {
  const p = d.patch;
  const mm = p.operations.modify_meta?.players ?? {};
  const basePlayers = d.base.meta.players;
  const setPlayers = (k: "min" | "max", text: string) => {
    const n = text.trim() === "" ? undefined : Math.floor(Number(text));
    const players = { ...mm, [k]: n !== undefined && Number.isFinite(n) && n >= 1 ? n : undefined };
    if (players[k] === undefined) delete players[k];
    const meta = { ...(p.operations.modify_meta ?? {}), players };
    if (!Object.keys(players).length) delete (meta as Record<string, unknown>).players;
    set(D.setPatchOps(d, { modify_meta: Object.keys(meta).length ? meta : undefined }));
  };
  const solo = p.operations.solo_config?.solo_thresholds ?? [];
  return h(
    "section",
    { class: "card" },
    h("h2", null, "Nakładka"),
    h("p", { class: "muted small" }, `Gra bazowa: ${d.base.meta.title} (${d.base.rows.length} wierszy)`),
    field("Nazwa", textInput(p.title, (v) => set(D.setPatchFields(d, { title: v.trim() || p.title })), { "data-testid": "patch-title" })),
    h(
      "div",
      { class: "grid2" },
      field(
        "Rodzaj",
        select(p.type, [["expansion", "Dodatek"], ["variant", "Wariant"], ["solo", "Tryb solo"]], (v) => {
          const type = v as typeof p.type;
          set(D.setPatchFields(d, { type, priority: type === "variant" ? 10 : type === "solo" ? 90 : Math.max(20, p.priority === 10 || p.priority === 90 ? 20 : p.priority) }));
        }),
      ),
      field("Priorytet", textInput(String(p.priority), (v) => Number.isFinite(Number(v)) && set(D.setPatchFields(d, { priority: Number(v) }))), "Warianty 10, dodatki 20+, solo 90"),
      field("Grupa wykluczająca", textInput(p.exclusive_group ?? "", (v) => set(D.setPatchFields(d, { exclusive_group: v.trim() || null }))), "Ta sama grupa = przełącznik radiowy"),
      field("Identyfikator", textInput(p.patch_id, (v) => set(D.setPatchFields(d, { patch_id: v.trim() || p.patch_id })), { readonly: !!d.editing_id })),
      field("Min. graczy", textInput(mm.min === undefined ? "" : String(mm.min), (v) => setPlayers("min", v), { placeholder: String(basePlayers.min) }), "Puste = bez zmian"),
      field("Maks. graczy", textInput(mm.max === undefined ? "" : String(mm.max), (v) => setPlayers("max", v), { placeholder: String(basePlayers.max), "data-testid": "patch-max" }), "Puste = bez zmian"),
      field(
        "Wygrywa",
        select(p.operations.modify_rules?.win_condition ?? "", [["", "(bez zmian)"], ["highest", "najwyższy wynik"], ["lowest", "najniższy wynik"]], (v) => {
          const rules = { ...(p.operations.modify_rules ?? {}) } as Record<string, unknown>;
          if (v) rules.win_condition = v;
          else delete rules.win_condition;
          set(D.setPatchOps(d, { modify_rules: Object.keys(rules).length ? rules : undefined }));
        }),
      ),
    ),
    p.type === "solo" || solo.length
      ? field(
          "Progi rang solo",
          textInput(solo.map((t) => t.min_score).join(", "), (v) => {
            try {
              const list = (parseField({ type: "numbers" }, v) as number[] | undefined) ?? [];
              set(D.setPatchOps(d, { solo_config: list.length ? { model: "byos", solo_thresholds: [...list].sort((a, b) => a - b).map((n) => ({ min_score: n, label: `${n}+ pkt` })) } : undefined }));
            } catch (e) {
              app.toast((e as Error).message);
            }
          }),
          "Np. 60, 70, 80",
        )
      : null,
  );
}

function patchRowsSection(app: App, d: D.PatchDraft, set: (x: D.Draft) => void): HTMLElement[] {
  const add = d.patch.operations.add_rows ?? [];
  const rep = d.patch.operations.replace_row ?? [];
  const removed = new Set(d.patch.operations.remove_row ?? []);
  const afterOptions = (selfId: string): [string, string][] => [
    ["", "(na końcu)"],
    ...d.base.rows.filter((r) => !removed.has(r.id)).map((r): [string, string] => [r.id, `po: ${r.label}`]),
    ...add.filter((a) => a.row.id !== selfId).map((a): [string, string] => [a.row.id, `po: ${a.row.label} (nowy)`]),
  ];
  const replaceable = d.base.rows.filter((r) => !rep.some((x) => x.row_id === r.id) && !removed.has(r.id));
  return [
    h("h2", null, `Nowe wiersze (${add.length})`),
    ...add.map((a, i) =>
      rowCard(app, d, "add_rows", a.row, i, set, field("Wstaw", select(a.after_row_id ?? "", afterOptions(a.row.id), (v) => set(D.setAfterRow(d, i, v || null))))),
    ),
    addRowBar(d, "add_rows", set),
    h("h2", null, `Zmienione wiersze gry bazowej (${rep.length})`),
    ...rep.map((r, i) => rowCard(app, d, "replace_row", r.row, i, set, h("div", { class: "muted small" }, `Zastępuje: ${d.base.rows.find((b) => b.id === r.row_id)?.label ?? r.row_id}`), true)),
    replaceable.length
      ? h(
          "div",
          { class: "add-row" },
          h("span", { class: "muted small" }, "Zmień wiersz:"),
          replaceable.map((r) => h("button", { type: "button", class: "chip", onclick: () => set(D.addRow(d, "replace_row", "direct_sum", r.id)) }, r.label)),
        )
      : h("span", null),
    h(
      "section",
      { class: "card" },
      h("h2", null, "Usunięte wiersze gry bazowej"),
      h(
        "div",
        { class: "chips" },
        d.base.rows.map((r) =>
          h("button", { type: "button", class: `chip ${removed.has(r.id) ? "removed" : ""}`, "aria-pressed": String(removed.has(r.id)), onclick: () => set(D.toggleRemoveRow(d, r.id)) }, removed.has(r.id) ? `✕ ${r.label}` : r.label),
        ),
      ),
      h("div", { class: "muted tiny" }, "Dotknij, aby usunąć lub przywrócić wiersz w tej nakładce."),
    ),
  ];
}

function rawJsonCard(app: App, d: D.Draft): HTMLElement {
  const area = h("textarea", { class: "mono", rows: 14, value: D.draftJson(d), spellcheck: false, "data-testid": "raw-json" });
  return h(
    "details",
    { class: "card" },
    h("summary", null, "{ } Surowy JSON"),
    area,
    h(
      "button",
      {
        type: "button",
        class: "btn",
        onclick: () => {
          try {
            app.setDraft(D.applyJson(d, area.value));
            app.toast("Zastosowano JSON.");
          } catch (e) {
            app.ui.reviewError = (e as Error).message;
            app.render();
          }
        },
      },
      "Zastosuj JSON",
    ),
  );
}

// ======================= Zarządzanie grą =======================

export function manageView(app: App): HTMLElement {
  const st = app.ui.manage!;
  const g = st.game;
  return h(
    "main",
    { class: "page" },
    topbar(app, g.meta.title, "#/"),
    h(
      "section",
      { class: "card" },
      h("div", null, `${playersLabel(g.meta.players.min, g.meta.players.max)} · ${g.rows.length} kategorii · ${g.rules.win_condition === "lowest" ? "wygrywa najniższy wynik" : "wygrywa najwyższy wynik"}`),
      h("div", { class: "muted small" }, st.info.origin === "starter" ? "Szablon z pakietu startowego" : st.info.has_starter ? "Poprawiona wersja szablonu z pakietu" : "Własny szablon"),
      h(
        "div",
        { class: "row-actions" },
        h("a", { class: "btn accent", href: `#/new/${encodeURIComponent(g.meta.game_id)}` }, "▶ Nowa partia"),
        h("a", { class: "btn", href: `#/edit/game/${encodeURIComponent(g.meta.game_id)}`, "data-testid": "edit-game" }, "✎ Edytuj szablon"),
        h("a", { class: "btn", href: `#/share/${encodeURIComponent(g.meta.game_id)}`, "data-testid": "share-game" }, "📤 Udostępnij"),
        st.info.origin === "user"
          ? h("button", { type: "button", class: "btn ghost", "data-testid": "delete-game", onclick: () => app.deleteGame(g.meta.game_id, st.info.has_starter) }, st.info.has_starter ? "↺ Przywróć oryginał" : "🗑 Usuń grę")
          : null,
      ),
    ),
    h("h2", null, "Dodatki, warianty i tryb solo"),
    st.patches.length === 0 ? h("p", { class: "muted" }, "Brak nakładek.") : null,
    st.patches.map(({ patch: p, info }) =>
      h(
        "div",
        { class: "card patch-item", "data-patch-item": p.patch_id },
        h("b", null, p.title),
        h("span", { class: "muted small" }, ` · ${p.type === "variant" ? "wariant" : p.type === "solo" ? "solo" : "dodatek"}${p.exclusive_group ? ` · grupa „${p.exclusive_group}”` : ""}${info.origin === "starter" ? " · z pakietu" : ""}`),
        h(
          "div",
          { class: "row-actions" },
          h("a", { class: "btn small", href: `#/edit/patch/${encodeURIComponent(p.patch_id)}` }, "✎ Edytuj"),
          info.origin === "user"
            ? h("button", { type: "button", class: "btn small ghost", onclick: () => app.deletePatch(p.patch_id, info.has_starter) }, info.has_starter ? "↺ Przywróć" : "🗑 Usuń")
            : null,
        ),
      ),
    ),
    h("a", { class: "btn wide", href: `#/ai/patch/${encodeURIComponent(g.meta.game_id)}`, "data-testid": "add-patch" }, "✨ Dodaj dodatek / wariant z instrukcji"),
  );
}
