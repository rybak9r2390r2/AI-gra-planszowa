// Ekran Przewodnika (#/guide/<gra>): obrazek gry, jeden krok na karcie, odpowiedzi pod kciukiem.
import type { GuideSpec, GuideStep } from "../games/guideTypes.ts";
import * as G from "./guide.ts";
import type { GuideState } from "./guide.ts";
import { icon, scene } from "./guideArt.ts";
import { h } from "./dom.ts";
import type { App } from "./main.ts";

export function guideView(app: App): HTMLElement {
  const { spec, state } = app.ui.guide!;
  if (!state) return startView(app, spec);
  return state.end ? endView(app, spec, state) : stepView(app, spec, state);
}

/** Kafelek gry na stronie głównej. */
export function guideTile(spec: GuideSpec): HTMLElement {
  const { min, max } = spec.players;
  return h(
    "a",
    { class: `g-tile g-${spec.theme}`, href: `#/guide/${spec.id}`, "data-guide": spec.id },
    scene(spec.theme),
    h("div", { class: "g-tile-text" }, h("b", null, spec.title), h("span", null, `${min}–${max} graczy`)),
  );
}

function shell(app: App, spec: GuideSpec, top: Node | null, body: (Node | null)[], dock: (Node | null)[]): HTMLElement {
  return h(
    "main",
    { class: `guide g-${spec.theme}` },
    scene(spec.theme),
    h(
      "header",
      { class: "g-top" },
      h("a", { class: "g-round", href: "#/", "aria-label": "Wstecz" }, "←"),
      top,
      app.ui.updateReady ? h("button", { type: "button", class: "g-chip", onclick: () => app.applyUpdate() }, "Aktualizuj") : null,
    ),
    h("div", { class: "g-body" }, body),
    h("div", { class: "g-dock" }, dock),
  );
}

const btn = (label: string, run: () => void, attrs: Record<string, unknown> = {}, ic?: string, sub?: string): HTMLElement =>
  h("button", { type: "button", onclick: run, ...attrs, class: `g-btn ${attrs.class ?? ""}` }, ic ? icon(ic) : null, h("span", null, label, sub ? h("small", null, sub) : null));

const avatar = (name: string, i: number): HTMLElement => h("span", { class: `g-avatar p${i}`, "aria-hidden": "true" }, name.trim().charAt(0).toUpperCase());

// ---------- początek ----------

function startView(app: App, spec: GuideSpec): HTMLElement {
  const g = app.ui.guide!;
  const rerender = () => app.render();
  return shell(
    app,
    spec,
    null,
    [
      h("div", { class: "g-hero" }, h("h1", null, spec.title), h("p", null, spec.subtitle)),
      h(
        "section",
        { class: "g-card left" },
        h("h2", null, "Kto gra?"),
        h("p", { class: "g-note" }, spec.firstPlayerHint),
        g.names.map((name, i) =>
          h(
            "div",
            { class: "g-player" },
            avatar(name || String(i + 1), i),
            h("input", { type: "text", value: name, placeholder: `Gracz ${i + 1}`, maxlength: "24", "aria-label": `Imię gracza ${i + 1}`, oninput: (e: Event) => { g.names[i] = (e.target as HTMLInputElement).value; } }),
            g.names.length > spec.players.min ? h("button", { type: "button", class: "g-x", "aria-label": `Usuń gracza ${i + 1}`, onclick: () => { g.names.splice(i, 1); rerender(); } }, "✕") : null,
          ),
        ),
        g.names.length < spec.players.max ? h("button", { type: "button", class: "g-link", "data-testid": "guide-add", onclick: () => { g.names.push(""); rerender(); } }, "+ Dodaj gracza") : null,
        h("h2", null, spec.choice.label),
        h(
          "div",
          { class: "g-choice", role: "radiogroup", "aria-label": spec.choice.label },
          spec.choice.options.map((o) =>
            h("button", { type: "button", role: "radio", "data-choice": o.value, "aria-checked": String(g.choice === o.value), onclick: () => { g.choice = o.value; rerender(); } }, h("b", null, o.label), h("span", null, o.hint)),
          ),
        ),
      ),
    ],
    [btn("Rozkładamy grę", () => app.startGuide(false), { class: "main", "data-testid": "guide-start" }), h("div", { class: "g-tools" }, h("button", { type: "button", "data-testid": "guide-skip-setup", onclick: () => app.startGuide(true) }, "Gra już rozłożona, od razu gramy"))],
  );
}

// ---------- krok ----------

function stepCard(step: GuideStep, id: string): HTMLElement {
  const lines = step.lines ?? [];
  return h(
    "section",
    { class: `g-card ${lines.length > 3 ? "long" : ""}`, role: "status", "data-testid": "guide-step", "data-step": id },
    icon(step.icon, "g-medal"),
    h("h2", null, step.title),
    lines.length === 1 ? h("p", { class: "g-line" }, lines[0]) : lines.length ? h("ol", null, lines.map((l) => h("li", null, l))) : null,
    step.note ? h("p", { class: "g-note" }, step.note) : null,
    step.danger ? h("p", { class: "g-danger" }, step.danger) : null,
  );
}

function stepView(app: App, spec: GuideSpec, s: GuideState): HTMLElement {
  const g = app.ui.guide!;
  const step = G.currentStep(spec, s);
  const player = G.currentPlayer(spec, s);
  const stage = spec.stages.findIndex((x) => x.id === step.stage);
  const everyone = !!spec.simultaneous || !!spec.rounds && s.pos.step === spec.rounds.start;
  const setup = step.stage ? null : G.setupProgress(spec, s);
  const status = step.stage ? G.statusFor(spec, s) : [];
  const steps = setup ? setup.of : spec.stages.length;
  const at = setup ? setup.at - 1 : stage;
  const top = h(
    "div",
    { class: "g-who", "data-testid": "guide-player" },
    step.stage && !everyone && s.players.length > 1 ? avatar(s.players[player], player) : null,
    h("div", null, h("b", null, setup ? "Przygotowanie" : spec.simultaneous ? `Runda ${s.pos.turn + 1} z ${spec.simultaneous}` : everyone ? "Wszyscy razem" : s.players.length > 1 ? s.players[player] : `Tura ${s.pos.turn + 1}`), h("span", null, setup ? `Krok ${setup.at} z ${setup.of}` : spec.stages[stage].label)),
  );
  const run = (o: (typeof step.options)[number]) => app.setGuide(G.advance(spec, s, o));
  const pics = step.options.length > 2;
  return h(
    "div",
    null,
    shell(
      app,
      spec,
      top,
      [
        h("div", { class: "g-dots", "aria-hidden": "true" }, Array.from({ length: steps }, (_, i) => h("i", { class: i === at ? "on" : i < at ? "done" : "" }))),
        G.lastRound(s) ? h("p", { class: "g-banner" }, spec.end.kind === "score" ? "Ostatnie tury!" : "Ostatnia runda!") : null,
        stepCard(step, s.pos.step),
        step.rules ? h("div", { class: "g-topics" }, G.rulesFor(spec, s).map((r) => h("button", { type: "button", "data-topic": r.title, onclick: () => app.guideSheet(r.title) }, icon(r.icon), r.title))) : null,
        status.length ? h("ul", { class: "g-status", "aria-label": "Ile zostało" }, status.map((x) => h("li", { class: x.low ? "low" : "", title: x.label }, icon(x.icon), h("b", null, x.value), h("span", null, x.label)))) : null,
      ],
      [
        h(
          "div",
          { class: `g-options ${pics ? "pics" : ""}` },
          // Przy pytaniu zostaje odpowiedź, a kto gra dalej, jest pod nią mniejszym drukiem.
          step.options.map((o, i) => {
            const next = o.go === "next" || o.go === "last" ? G.nextLabel(spec, s, o) : "";
            const asked = step.options.length > 1;
            return btn(next && !asked ? next : o.label, () => run(o), { class: i === 0 && !pics ? "main" : "", "data-go": o.go }, o.icon, asked ? next : "");
          }),
        ),
        h(
          "div",
          { class: "g-tools" },
          h("button", { type: "button", "data-testid": "guide-back", disabled: !s.trail.length, onclick: () => app.setGuide(G.back(spec, s)) }, "↶ Cofnij"),
          setup
            ? h("button", { type: "button", "data-testid": "guide-skip", onclick: () => app.setGuide(G.advance(spec, s, { go: spec.rounds?.start ?? spec.turnStart })) }, "Pomiń")
            : [
                h("button", { type: "button", "data-testid": "guide-rules", onclick: () => app.guideSheet("") }, "Zasady"),
                G.lastRound(s) || (spec.end.kind === "score" && !spec.end.button) ? null : h("button", { type: "button", "data-testid": "guide-end", onclick: () => app.setGuide(G.openEnd(s)) }, spec.end.kind === "coop" ? "Koniec gry?" : spec.end.button),
              ],
        ),
      ],
    ),
    g.sheet === null ? null : rulesSheet(app, spec, s, g.sheet),
  );
}

function rulesSheet(app: App, spec: GuideSpec, s: GuideState, open: string): HTMLElement {
  const close = () => app.guideSheet(null);
  const all = G.rulesFor(spec, s);
  const shown = open ? all.filter((r) => r.title === open) : all;
  return h(
    "div",
    { class: `g-backdrop g-${spec.theme}`, onclick: (e: Event) => { if (e.target === e.currentTarget) close(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Escape") close(); } },
    h(
      "div",
      { class: "g-sheet", role: "dialog", "aria-modal": "true", "aria-label": open || "Zasady w skrócie", "data-testid": "guide-sheet" },
      shown.map((r) => h("details", { open: !!open }, h("summary", null, icon(r.icon), r.title), h("ul", null, r.lines.map((l) => h("li", null, l))))),
      btn("Zamknij", close, { class: "main", "data-testid": "guide-sheet-close" }),
    ),
  );
}

// ---------- koniec gry ----------

function endView(app: App, spec: GuideSpec, s: GuideState): HTMLElement {
  const set = (next: GuideState) => () => app.setGuide(next);
  const end = spec.end;
  const list = (items: string[]) => h("ul", null, items.map((l) => h("li", null, l)));
  const tools = (label: string) => h("div", { class: "g-tools" }, h("button", { type: "button", "data-testid": "guide-back", onclick: set(G.back(spec, s)) }, label));
  if (s.end === "open" && end.kind === "coop") {
    return shell(
      app,
      spec,
      null,
      [
        h("section", { class: "g-card" }, icon("crown", "g-medal"), h("h2", null, "Wygrana: oba warunki"), list(end.win)),
        h("section", { class: "g-card plain" }, h("h2", null, "Przegrana: wystarczy jeden"), list(end.lose)),
      ],
      [h("div", { class: "g-options" }, btn("Wygraliśmy!", set(G.setEnd(s, "win")), { class: "main", "data-testid": "guide-win" }), btn("Przegraliśmy", set(G.setEnd(s, "lose")), { "data-testid": "guide-lose" })), tools("↶ Gramy dalej")],
    );
  }
  if (end.kind === "score") {
    const c = G.context(spec, s);
    if (!G.lastRound(s)) {
      return shell(app, spec, null, [h("section", { class: "g-card" }, icon("flag", "g-medal"), h("h2", null, end.question), end.lines!(c).map((l) => h("p", { class: "g-line" }, l)))], [
        h("div", { class: "g-options" }, btn("Tak, ostatnie tury", set(G.playLastRound(s, spec)), { class: "main", "data-testid": "guide-last" })),
        tools("↶ Jeszcze nie"),
      ]);
    }
    const note = end.note(c);
    return shell(app, spec, null, [h("section", { class: "g-card" }, icon("star", "g-medal"), h("h2", null, end.title), h("ol", null, end.score(c).map((l) => h("li", null, l))), note ? h("p", { class: "g-note" }, note) : null)], [
      btn("Policz punkty", () => app.scoreGuide(), { class: "main", "data-testid": "guide-score" }),
      h("div", { class: "g-tools" }, h("button", { type: "button", "data-testid": "guide-back", onclick: set(G.back(spec, s)) }, "↶ Cofnij"), h("button", { type: "button", "data-testid": "guide-new", onclick: () => app.newGuide() }, "Nowa gra")),
    ]);
  }
  if (s.end === "open" && end.kind === "race") {
    const rivals = G.contenders(spec, s);
    if (!G.lastRound(s) && rivals === s.players) {
      return shell(app, spec, null, [h("section", { class: "g-card" }, icon("flag", "g-medal"), h("h2", null, end.question), h("p", { class: "g-line" }, end.lines[0]))], [
        h("div", { class: "g-options" }, btn("Tak, dogrywamy rundę", set(G.playLastRound(s)), { class: "main", "data-testid": "guide-last" })),
        tools("↶ Jeszcze nie"),
      ]);
    }
    return shell(
      app,
      spec,
      null,
      [
        h(
          "section",
          { class: "g-card" },
          icon("crown", "g-medal"),
          h("h2", null, end.pick),
          h("div", { class: "g-pick" }, rivals.map((p, i) => h("button", { type: "button", "aria-pressed": String(s.winners.includes(i)), "data-winner": i, onclick: set(G.toggleWinner(s, i)) }, avatar(p, i), p))),
          h("p", { class: "g-note" }, rivals === s.players ? end.tie : end.rival!.tie),
        ),
      ],
      [btn("Ogłoś wynik!", set({ ...s, end: "win" }), { class: "main", "data-testid": "guide-announce", disabled: !s.winners.length }), tools("↶ Cofnij")],
    );
  }
  const won = s.end === "win";
  const reason = won ? null : G.lostReason(spec, s);
  const names = end.kind === "race" ? G.contenders(spec, s).filter((_, i) => s.winners.includes(i)) : s.players;
  const count = end.kind === "coop" ? (won ? end.winCount : end.loseCount) : null;
  const change = (d: number) => () => app.setGuide(G.setCount(spec, s, s.count + d));
  return shell(
    app,
    spec,
    null,
    [
      h(
        "section",
        { class: "g-card", role: "status", "data-testid": "guide-result" },
        icon(won ? "crown" : "orc", "g-medal"),
        h("h2", null, !won ? "Klęska" : names.length > 1 && end.kind === "race" ? "Remis!" : end.kind === "race" ? "Wygrywa" : "Zwycięstwo!"),
        reason ? h("p", { class: "g-line" }, reason) : null,
        h("p", { class: "g-names" }, names.join(", ")),
        count
          ? [
              h("p", { class: "g-line" }, count.label),
              h("div", { class: "g-count" }, h("button", { type: "button", "aria-label": "Mniej", onclick: change(-1) }, "−"), h("b", { "data-testid": "guide-count" }, s.count), h("button", { type: "button", "aria-label": "Więcej", onclick: change(1) }, "+")),
            ]
          : null,
        end.kind === "coop" ? h("p", { class: "g-note" }, end.note) : null,
      ),
    ],
    [btn("Nowa gra", () => app.newGuide(), { class: "main", "data-testid": "guide-new" }), tools("↶ Cofnij")],
  );
}
