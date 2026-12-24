// Ekran Przewodnika (#/guide/<gra>): jeden krok naraz, duże litery, przyciski z odpowiedziami.
import type { GuideSpec } from "../games/guides.ts";
import { advance, back, currentPlayer, currentStep, nextPlayer, setCount, setEnd } from "./guide.ts";
import type { GuideState } from "./guide.ts";
import { h } from "./dom.ts";
import type { App } from "./main.ts";
import { header } from "./views.ts";

export function guideView(app: App): HTMLElement {
  const { spec, state } = app.ui.guide!;
  if (!state) return startView(app, spec);
  return state.end ? endView(app, spec, state) : stepView(app, spec, state);
}

// ---------- początek ----------

function startView(app: App, spec: GuideSpec): HTMLElement {
  const g = app.ui.guide!;
  const rerender = () => app.render();
  return h(
    "main",
    { class: "page" },
    header(app, spec.title, "#/"),
    h("p", { class: "muted" }, "Przewodnik mówi, co teraz zrobić. Karty i figurki zostają na stole."),
    h("h2", null, "Gracze"),
    h("p", { class: "muted small" }, spec.firstPlayerHint),
    g.names.map((name, i) =>
      h(
        "div",
        { class: "player-input" },
        h("input", { type: "text", value: name, placeholder: `Gracz ${i + 1}`, maxlength: "24", "aria-label": `Imię gracza ${i + 1}`, oninput: (e: Event) => { g.names[i] = (e.target as HTMLInputElement).value; } }),
        g.names.length > spec.players.min
          ? h("button", { type: "button", class: "btn ghost", "aria-label": `Usuń gracza ${i + 1}`, onclick: () => { g.names.splice(i, 1); rerender(); } }, "✕")
          : null,
      ),
    ),
    g.names.length < spec.players.max
      ? h("button", { type: "button", class: "btn", "data-testid": "guide-add", onclick: () => { g.names.push(""); rerender(); } }, "+ Dodaj gracza")
      : null,
    h("h2", null, spec.difficulty.label),
    h(
      "div",
      { class: "radio-group", role: "radiogroup", "aria-label": spec.difficulty.label },
      spec.difficulty.options.map((o) =>
        h("button", { type: "button", class: `seg ${g.difficulty === o.value ? "on" : ""}`, role: "radio", "aria-checked": String(g.difficulty === o.value), onclick: () => { g.difficulty = o.value; rerender(); } }, o.label),
      ),
    ),
    h(
      "div",
      { class: "sticky-actions" },
      h("button", { type: "button", class: "btn", "data-testid": "guide-skip-setup", onclick: () => app.startGuide(true) }, "Gra już rozłożona"),
      h("button", { type: "button", class: "btn accent wide", "data-testid": "guide-start", onclick: () => app.startGuide(false) }, "Rozkładamy grę"),
    ),
  );
}

// ---------- krok ----------

function stepView(app: App, spec: GuideSpec, s: GuideState): HTMLElement {
  const step = currentStep(spec, s);
  const setupIds = Object.keys(spec.steps).filter((id) => !spec.steps[id].stage);
  const stage = spec.stages.findIndex((x) => x.id === step.stage);
  return h(
    "main",
    { class: "page guide" },
    header(app, spec.title, "#/"),
    step.stage
      ? [
          h("div", { class: "guide-player", "data-testid": "guide-player" }, s.players.length > 1 ? `Tura: ${currentPlayer(s)}` : `Tura ${s.pos.turn + 1}`),
          h("ol", { class: "guide-stages" }, spec.stages.map((x, i) => h("li", { class: i === stage ? "on" : i < stage ? "done" : "", ...(i === stage ? { "aria-current": "step" } : {}) }, x.label))),
        ]
      : h("div", { class: "guide-player" }, `Przygotowanie ${setupIds.indexOf(s.pos.step) + 1} z ${setupIds.length}`),
    h(
      "section",
      { class: "guide-step", role: "status", "data-testid": "guide-step", "data-step": s.pos.step },
      h("h2", null, step.title),
      step.lines ? h("ol", null, step.lines.map((l) => h("li", null, l))) : null,
      step.note ? h("p", { class: "muted" }, step.note) : null,
      step.danger ? h("p", { class: "guide-danger" }, `⚠ ${step.danger}`) : null,
    ),
    h(
      "div",
      { class: "guide-options" },
      step.options.map((o, i) => h("button", { type: "button", class: `btn ${i === 0 ? "accent" : ""}`, "data-go": o.go, onclick: () => app.setGuide(advance(spec, s, o.go)) }, o.go === "next" && s.players.length > 1 ? `Koniec tury → ${nextPlayer(s)}` : o.label)),
    ),
    step.rules ? h("section", null, h("h2", null, "Jak działa…"), rules(spec)) : null,
    step.stage && !step.rules ? h("details", { class: "guide-rule" }, h("summary", null, "Zasady w skrócie"), rules(spec)) : null,
    h(
      "div",
      { class: "sticky-actions" },
      h("button", { type: "button", class: "btn", "data-testid": "guide-back", disabled: !s.trail.length, onclick: () => app.setGuide(back(s)) }, "↶ Cofnij"),
      step.stage
        ? h("button", { type: "button", class: "btn wide", "data-testid": "guide-end", onclick: () => app.setGuide(setEnd(s, "open")) }, "Czy to koniec gry?")
        : h("button", { type: "button", class: "btn wide", "data-testid": "guide-skip", onclick: () => app.setGuide(advance(spec, s, spec.turnStart)) }, "Pomiń przygotowanie"),
    ),
  );
}

const rules = (spec: GuideSpec): HTMLElement[] =>
  spec.rules.map((r) => h("details", { class: "guide-rule" }, h("summary", null, r.title), h("ul", null, r.lines.map((l) => h("li", null, l)))));

// ---------- koniec gry ----------

function endView(app: App, spec: GuideSpec, s: GuideState): HTMLElement {
  const list = (items: string[]) => h("ul", null, items.map((l) => h("li", null, l)));
  const backButton = h("button", { type: "button", class: "btn", "data-testid": "guide-back", onclick: () => app.setGuide(back(s)) }, s.end === "open" ? "↶ Gramy dalej" : "↶ Cofnij");
  if (s.end === "open") {
    return h(
      "main",
      { class: "page guide" },
      header(app, spec.title, "#/"),
      h("section", { class: "guide-step" }, h("h2", null, "Wygrana: oba warunki naraz"), list(spec.end.win)),
      h("div", { class: "guide-options" }, h("button", { type: "button", class: "btn accent", "data-testid": "guide-win", onclick: () => app.setGuide(setEnd(s, "win")) }, "Wygraliśmy!")),
      h("section", { class: "guide-step" }, h("h2", null, "Przegrana: wystarczy jeden"), list(spec.end.lose)),
      h("div", { class: "guide-options" }, h("button", { type: "button", class: "btn", "data-testid": "guide-lose", onclick: () => app.setGuide(setEnd(s, "lose")) }, "Przegraliśmy")),
      h("div", { class: "sticky-actions" }, backButton),
    );
  }
  const won = s.end === "win";
  const count = won ? spec.end.winCount : spec.end.loseCount;
  const change = (d: number) => app.setGuide(setCount(spec, s, s.count + d));
  return h(
    "main",
    { class: "page guide" },
    header(app, spec.title, "#/"),
    h(
      "section",
      { class: "guide-step center", role: "status", "data-testid": "guide-result" },
      h("h2", null, won ? "🏆 Zwycięstwo!" : "Klęska"),
      h("p", null, s.players.join(", ")),
      h("p", { class: "muted" }, count.label),
      h(
        "div",
        { class: "guide-count" },
        h("button", { type: "button", class: "btn", "aria-label": "Mniej", onclick: () => change(-1) }, "−"),
        h("b", { "data-testid": "guide-count" }, s.count),
        h("button", { type: "button", class: "btn", "aria-label": "Więcej", onclick: () => change(1) }, "+"),
      ),
      h("p", { class: "muted" }, "Zapiszcie wynik w kronice z pudełka. Aplikacja nie dodaje go do historii."),
    ),
    h("div", { class: "sticky-actions" }, backButton, h("button", { type: "button", class: "btn accent wide", "data-testid": "guide-new", onclick: () => app.newGuide() }, "Nowa gra")),
  );
}
