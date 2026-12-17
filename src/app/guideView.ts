// Ekran Przewodnika Krok po Kroku (telefon na stole, makieta 390×844): górny pasek
// (← gra, tytuł, 🎤, 🔊), Ukończone (ostatni krok + Cofnij, starsze zwinięte), jedna karta TERAZ,
// zielony przycisk ZALICZONE (zawsze aktywny), zwijana lista DALEJ (N) i dolne zakładki
// Przewodnik · Arkusz Punktów · Historia · Zasady. Modal „🤖 Zapytaj AI o zasadę”.
import type { GameGuideSpec, GuideActionCard, GuideState, GuideStep } from "../engine/index.ts";
import { currentStep, resolveStep } from "../engine/index.ts";
import * as GC from "./guideController.ts";
import type { App } from "./main.ts";
import { h } from "./dom.ts";

type Kid = Node | null | Kid[];

export function guideView(app: App): HTMLElement {
  const rec = app.match!;
  const spec = rec.manifest_snapshot.guide!;
  const state = app.guide!;
  const ui = app.ui.guide;
  let body: Kid[];
  if (ui.tab === "history") body = historyTab(app, spec, state);
  else if (ui.tab === "rules") body = rulesTab(app, spec, state);
  else body = guideTab(app, spec, state);
  return h(
    "main",
    { class: `page guide tab-${ui.tab}`, "data-testid": "guide" },
    topBar(app),
    rec.status !== "active" ? h("p", { class: "g-note", role: "status" }, "Partia zakończona: przewodnik tylko do wglądu.") : null,
    h("div", { class: "g-body" }, body),
    bottomNav(app),
    ui.ai ? aiModal(app, spec, state) : null,
  );
}

// ---------- górny pasek ----------

function topBar(app: App): HTMLElement {
  const ui = app.ui.guide;
  const rec = app.match!;
  return h(
    "header",
    { class: "g-top" },
    h("a", { class: "g-back", href: "#/", "data-testid": "guide-back", "aria-label": `Wróć: ${rec.game_title}` }, "← ", h("span", null, rec.game_title)),
    h("div", { class: "g-title" }, "Asystent Rozgrywki"),
    h(
      "div",
      { class: "g-icons" },
      app.ui.voice.supported && rec.status === "active"
        ? h("button", { type: "button", class: `g-icon ${ui.listening ? "on" : ""}`, "data-testid": "guide-mic", "aria-label": ui.listening ? "Zatrzymaj komendę głosową" : "Komenda głosowa", "aria-pressed": String(ui.listening), onclick: () => app.guideVoice() }, ui.listening ? "■" : "🎤")
        : null,
      app.ui.flow.voiceOutSupported
        ? h("button", { type: "button", class: `g-icon ${ui.reading ? "on" : ""}`, "data-testid": "guide-read", "aria-label": ui.reading ? "Zatrzymaj czytanie" : "Czytaj kartę TERAZ", "aria-pressed": String(ui.reading), onclick: () => app.guideRead() }, ui.reading ? "⏹" : "🔊")
        : null,
    ),
  );
}

// ---------- dolne zakładki ----------

function bottomNav(app: App): HTMLElement {
  const tab = app.ui.guide.tab;
  const item = (id: GC.GuideTab | "sheet", icon: string, label: string, run: () => void) =>
    h(
      "button",
      { type: "button", class: `g-nav-btn ${tab === id ? "on" : ""}`, "data-tab": id, "aria-current": tab === id ? "page" : undefined, onclick: run },
      h("span", { class: "nav-icon", "aria-hidden": "true" }, icon),
      h("span", null, label),
    );
  return h(
    "nav",
    { class: "g-nav", "aria-label": "Przewodnik" },
    item("guide", "🧭", "Przewodnik", () => app.guideTab("guide")),
    item("sheet", "📋", "Arkusz Punktów", () => app.guideToSheet()),
    item("history", "🕘", "Historia", () => app.guideTab("history")),
    item("rules", "📖", "Zasady", () => app.guideTab("rules")),
  );
}

// ---------- zakładka Przewodnik ----------

function paragraphs(text: string): HTMLElement[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => h("p", { class: "g-desc" }, p));
}

function guideTab(app: App, spec: GameGuideSpec, state: GuideState): Kid[] {
  const ui = app.ui.guide;
  const raw = currentStep(spec, state);
  const step = resolveStep(raw, state.roundCounter);
  const done = GC.completedView(spec, state);
  const next = GC.upcoming(spec, state);
  const buttons = GC.doneButtons(spec, state);
  return [
    done.last ? completedSection(app, done) : null,
    h(
      "section",
      { class: "g-section" },
      h("h3", { class: "g-head" }, "TERAZ"),
      h(
        "article",
        { class: "g-card g-now", "data-testid": "guide-now", "data-step": raw.id, "data-kind": raw.kind },
        h("div", { class: "g-badge", "data-testid": "guide-badge" }, GC.badge(spec, state)),
        h("h2", { class: "g-step-title", "data-testid": "guide-title" }, step.title),
        paragraphs(step.description),
        step.example ? h("div", { class: "g-example", "data-testid": "guide-example" }, h("b", null, "💡 Przykład: "), step.example) : null,
        step.actions?.length ? actionTiles(app, step.actions) : null,
        // Dwa przyciski pomocnicze w jednym rzędzie, żeby karta tury mieściła się na ekranie 390×844.
        h(
          "div",
          { class: step.details?.length ? "g-helpers" : "" },
          step.details?.length
            ? h(
                "button",
                { type: "button", class: "g-helper", "data-testid": "guide-details-toggle", "aria-expanded": String(ui.details), onclick: () => app.guideToggleDetails() },
                ui.details ? "👁 Ukryj szczegóły" : "👁 Szczegóły / Dodatki",
              )
            : null,
          h("button", { type: "button", class: "g-helper", "data-testid": "guide-ai", onclick: () => app.guideAiOpen() }, "🤖 Zapytaj AI o zasadę"),
        ),
        step.details?.length && ui.details ? h("ul", { class: "g-details", "data-testid": "guide-details" }, step.details.map((d) => h("li", null, d))) : null,
      ),
    ),
    state.finished
      ? h(
          "div",
          { class: "g-done-row" },
          h("p", { class: "g-note", role: "status" }, "🏁 Przewodnik zakończony. Punkty liczycie w Arkuszu Punktów; Cofnij wraca do ostatniego kroku."),
          h("button", { type: "button", class: "g-primary", "data-testid": "guide-open-sheet", onclick: () => app.guideToSheet() }, "📋 OTWÓRZ ARKUSZ PUNKTÓW"),
        )
      : h(
          "div",
          { class: `g-done-row ${buttons.length > 1 ? "two" : ""}` },
          buttons.map((b) =>
            h("button", { type: "button", class: `g-primary ${b.intent}`, "data-testid": b.testid, onclick: () => app.guideCommand(b.command) }, b.label),
          ),
        ),
    next.length ? upcomingSection(app, next) : null,
  ];
}

function completedSection(app: App, done: GC.CompletedView): HTMLElement {
  const ui = app.ui.guide;
  const last = done.last!;
  return h(
    "section",
    { class: "g-section", "data-testid": "guide-completed" },
    h("h3", { class: "g-head" }, "Ukończone"),
    done.older.length
      ? h(
          "button",
          { type: "button", class: "g-bar g-older", "data-testid": "guide-older", "aria-expanded": String(ui.olderOpen), onclick: () => app.guideToggle("olderOpen") },
          h("span", null, `Ukończono ${GC.stepsWord(done.older.length)}`),
          h("span", { "aria-hidden": "true" }, ui.olderOpen ? "⌃" : "⌄"),
        )
      : null,
    ui.olderOpen && done.older.length
      ? h("ol", { class: "g-older-list" }, done.older.map((e) => h("li", null, h("span", { class: "g-check small" }, "✓"), `${e.number}. ${e.title}`)))
      : null,
    h(
      "div",
      { class: "g-bar g-last", "data-testid": "guide-last-done" },
      h("span", { class: "g-check", "aria-hidden": "true" }, "✓"),
      h("span", { class: "g-bar-text" }, `${last.number}. ${last.title}`),
      app.match!.status === "active" ? h("button", { type: "button", class: "g-undo", "data-testid": "guide-undo", onclick: () => app.guideCommand({ type: "undo" }) }, "Cofnij") : null,
    ),
  );
}

function actionTiles(app: App, actions: GuideActionCard[]): HTMLElement {
  const open = app.ui.guide.action;
  const sel = actions.find((a) => a.id === open);
  return h(
    "div",
    { class: "g-actions-wrap" },
    h(
      "div",
      { class: `g-tiles ${actions.length > 2 ? "grid" : ""}` },
      actions.map((a) =>
        h(
          "button",
          { type: "button", class: `g-tile ${a.id === open ? "on" : ""}`, "data-action": a.id, "aria-expanded": String(a.id === open), onclick: () => app.guideAction(a.id === open ? null : a.id) },
          a.icon ? h("span", { class: "g-tile-icon", "aria-hidden": "true" }, a.icon) : null,
          h("span", { class: "g-tile-title" }, a.title),
          a.subtitle ? h("span", { class: "g-tile-sub" }, a.subtitle) : null,
        ),
      ),
    ),
    sel
      ? h(
          "div",
          { class: "g-action-panel", "data-testid": "guide-action-panel", role: "region", "aria-label": sel.title },
          h("b", null, sel.icon ? `${sel.icon} ` : "", sel.title),
          h("ol", { class: "g-action-steps" }, sel.steps.map((s) => h("li", null, s))),
          sel.reminder ? h("p", { class: "g-reminder" }, "⚠️ ", sel.reminder) : null,
          h("button", { type: "button", class: "g-helper", "data-testid": "guide-action-close", onclick: () => app.guideAction(null) }, "Rozumiem — zamknij"),
        )
      : null,
  );
}

function upcomingSection(app: App, next: GC.UpcomingEntry[]): HTMLElement {
  const ui = app.ui.guide;
  return h(
    "section",
    { class: "g-section", "data-testid": "guide-upcoming" },
    h(
      "button",
      { type: "button", class: "g-head g-toggle", "data-testid": "guide-upcoming-toggle", "aria-expanded": String(ui.upcomingOpen), onclick: () => app.guideToggle("upcomingOpen") },
      `DALEJ (${next.length}) ${ui.upcomingOpen ? "▴" : "▾"}`,
    ),
    ui.upcomingOpen
      ? next.map((e) =>
          h(
            "div",
            { class: "g-card g-next", "data-next-step": e.stepId },
            h(
              "button",
              { type: "button", class: "g-bar g-next-bar", "aria-expanded": String(ui.preview === e.stepId), onclick: () => app.guidePreview(ui.preview === e.stepId ? null : e.stepId) },
              h("span", { class: "g-bar-text" }, `${e.number}. ${e.title}`),
              h("span", { "aria-hidden": "true" }, ui.preview === e.stepId ? "⌃" : ">"),
            ),
            ui.preview === e.stepId
              ? h(
                  "div",
                  { class: "g-preview" },
                  h("div", { class: "g-phase" }, e.phaseLabel),
                  paragraphs(e.description),
                  h("button", { type: "button", class: "g-helper", "data-testid": "guide-jump", onclick: () => app.guideCommand({ type: "jump", stepId: e.stepId }) }, "Przejdź do tego kroku"),
                )
              : null,
          ),
        )
      : null,
  );
}

// ---------- zakładka Historia ----------

function historyTab(app: App, spec: GameGuideSpec, state: GuideState): Kid[] {
  const list = GC.logEntries(spec, state).reverse();
  const active = app.match!.status === "active";
  return [
    h("h2", { class: "g-tab-title" }, "Historia partii"),
    list.length
      ? h(
          "ol",
          { class: "g-history", "data-testid": "guide-history", reversed: true },
          list.map((e) =>
            h(
              "li",
              { class: "g-card g-history-item", "data-log": String(e.logIndex) },
              h("span", { class: "g-check", "aria-hidden": "true" }, "✓"),
              h("div", { class: "g-bar-text" }, h("div", { class: "g-phase" }, e.phaseLabel), `${e.number}. ${e.title}`),
              active
                ? h("button", { type: "button", class: "g-undo", "data-testid": "guide-rewind", onclick: () => app.guideCommand({ type: "rewind", logIndex: e.logIndex }, "guide") }, "↩ Wróć tutaj")
                : null,
            ),
          ),
        )
      : h("p", { class: "g-note" }, "Jeszcze nic nie zaliczono. Ukończone kroki pojawią się tutaj."),
  ];
}

// ---------- zakładka Zasady ----------

function rulesTab(app: App, spec: GameGuideSpec, state: GuideState): Kid[] {
  const st = app.settings;
  const cheat = GC.turnCheatSheet(spec);
  const toggle = (label: string, value: boolean, testid: string, onChange: (v: boolean) => void) =>
    h(
      "label",
      { class: "g-setting" },
      h("span", null, label),
      h("input", { type: "checkbox", class: "switch", checked: value, "data-testid": testid, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }),
    );
  return [
    h("h2", { class: "g-tab-title" }, "Mapa etapów"),
    h(
      "ol",
      { class: "g-map", "data-testid": "guide-map" },
      GC.rulesMap(spec, state).map((e) =>
        h(
          "li",
          null,
          h(
            "button",
            { type: "button", class: `g-bar g-map-item ${e.current ? "on" : ""}`, "data-map-step": e.stepId, "aria-current": e.current ? "step" : undefined, onclick: () => app.guideCommand({ type: "jump", stepId: e.stepId }, "guide") },
            h("span", { class: `g-check ${e.done ? "" : "todo"}`, "aria-hidden": "true" }, e.current ? "★" : e.done ? "✓" : String(e.number)),
            h("span", { class: "g-bar-text" }, h("span", { class: "g-phase" }, e.phaseLabel), h("br"), `${e.number}. ${e.title}`),
            h("span", { "aria-hidden": "true" }, ">"),
          ),
        ),
      ),
    ),
    cheat.length
      ? [
          h("h2", { class: "g-tab-title" }, "Ściągawka tury"),
          h(
            "div",
            { class: "g-cheat", "data-testid": "guide-cheat" },
            cheat.map((a) =>
              h(
                "details",
                { class: "g-card g-cheat-item" },
                h("summary", null, a.icon ? `${a.icon} ` : "", a.title, a.subtitle ? h("span", { class: "g-tile-sub" }, ` · ${a.subtitle}`) : null),
                h("ol", { class: "g-action-steps" }, a.steps.map((s) => h("li", null, s))),
                a.reminder ? h("p", { class: "g-reminder" }, "⚠️ ", a.reminder) : null,
              ),
            ),
          ),
        ]
      : null,
    h("h2", { class: "g-tab-title" }, "Ustawienia"),
    toggle("Ciemny motyw", st.guide_theme === "dark", "guide-theme", (v) => app.saveSettings({ ...st, guide_theme: v ? "dark" : "light" })),
    app.ui.flow.voiceOutSupported ? toggle("Czytaj automatycznie po zmianie kroku", st.guide_auto_read, "guide-auto-read", (v) => app.saveSettings({ ...st, guide_auto_read: v })) : null,
    app.match!.status === "active" ? h("button", { type: "button", class: "g-helper danger", "data-testid": "guide-reset", onclick: () => app.guideReset() }, "↺ Zacznij przewodnik od początku") : null,
  ];
}

// ---------- 🤖 Zapytaj AI o zasadę ----------

function aiModal(app: App, spec: GameGuideSpec, state: GuideState): HTMLElement {
  const ai = app.ui.guide.ai!;
  const rec = app.match!;
  const step: GuideStep = resolveStep(currentStep(spec, state), state.roundCounter);
  const hasKey = !!app.aiSettings.gemini_api_key;
  const close = () => app.guideAiClose();
  return h(
    "div",
    { class: "sheet-backdrop", onclick: (e: Event) => e.target === e.currentTarget && close() },
    h(
      "div",
      { class: "sheet g-ai", role: "dialog", "aria-label": "Zapytaj AI o zasadę", "data-testid": "guide-ai-modal" },
      h("div", { class: "sheet-head" }, h("div", null, h("b", null, "🤖 Zapytaj AI o zasadę"), h("div", { class: "muted small" }, `${rec.game_title}${rec.patch_titles.length ? ` · ${rec.patch_titles.join(", ")}` : ""}`)), h("button", { type: "button", class: "btn ghost", "aria-label": "Zamknij", onclick: close }, "✕")),
      h("p", { class: "muted small" }, `Kontekst: ${step.phaseLabel} — ${step.title}`),
      h("textarea", {
        rows: 3,
        value: ai.question,
        placeholder: "Np. Czy mogę użyć nektaru jako dowolnego jedzenia do mocy tej karty?",
        "data-testid": "guide-ai-question",
        "aria-label": "Pytanie",
        oninput: (e: Event) => (ai.question = (e.target as HTMLTextAreaElement).value),
      }),
      h(
        "label",
        { class: "file-drop small" },
        h("span", null, ai.file ? `📷 ${ai.file.name}` : "📷 Dodaj zdjęcie karty (opcjonalnie)"),
        h("input", { type: "file", accept: "image/*", "data-testid": "guide-ai-photo", onchange: (e: Event) => app.guideAiFile((e.target as HTMLInputElement).files?.[0] ?? null) }),
      ),
      ai.error ? h("p", { class: "error", role: "alert" }, ai.error) : null,
      ai.answer
        ? h(
            "div",
            { class: "g-answer", "data-testid": "guide-ai-answer" },
            ai.answer.split(/\n+/).filter(Boolean).map((p) => h("p", null, p)),
            app.ui.flow.voiceOutSupported ? h("button", { type: "button", class: "g-helper", "data-testid": "guide-ai-speak", onclick: () => app.guideAiSpeak() }, "🔊 Przeczytaj odpowiedź") : null,
          )
        : null,
      hasKey
        ? h(
            "div",
            { class: "row-actions" },
            ai.busy
              ? [h("div", { class: "spinner" }, "Pytam Gemini…"), h("button", { type: "button", class: "btn", onclick: () => app.guideAiAbort() }, "Przerwij")]
              : h("button", { type: "button", class: "g-primary", "data-testid": "guide-ai-send", onclick: () => app.guideAiAsk() }, "Zapytaj Gemini"),
          )
        : null,
      h(
        "div",
        { class: "g-ai-alt" },
        h("button", { type: "button", class: "g-helper", "data-testid": "guide-ai-copy", onclick: () => app.guideAiCopy() }, "📋 Skopiuj pytanie z kontekstem"),
        hasKey
          ? null
          : h("p", { class: "muted small" }, "Wklej je w dowolnym czacie AI albo ", h("a", { href: "#/ai/new", class: "g-link", "data-testid": "guide-ai-key", onclick: () => app.guideAiKeySettings() }, "wpisz klucz Gemini w ustawieniach"), ", żeby pytać bez wychodzenia z gry."),
      ),
    ),
  );
}
