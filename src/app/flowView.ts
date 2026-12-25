// Ekran Asystenta Rozgrywki (telefon na stole), układ „pilota”: krótki pasek górny (status,
// Cofnij, ⚙), dolne zakładki (Teraz · Gracze · Etapy · Arkusz) i w zakładce Teraz jedna karta
// naraz z dużymi przyciskami w strefie kciuka. Każdy przycisk karty jest też celem komendy
// głosowej (flowVoice.ts), więc głos robi dokładnie to samo, co kliknięcie.
import type { FlowState, GameFlowSpec } from "../engine/index.ts";
import { setupProblems } from "../engine/index.ts";
import * as FC from "./flowController.ts";
import type { VarCell } from "./flowController.ts";
import type { VoiceTarget } from "./flowVoice.ts";
import type { App } from "./main.ts";
import { h } from "./dom.ts";

type Kid = Node | null | Kid[];

export interface VoiceAction {
  target: VoiceTarget;
  run: () => void;
}

interface BtnOpts {
  cls?: string;
  testid?: string;
  aliases?: string[];
  primary?: boolean;
  disabled?: boolean;
  attrs?: Record<string, string>;
  title?: string;
}

/** Przycisk zarejestrowany jako cel komendy głosowej (o ile jest aktywny). */
function makeBtn(voice: VoiceAction[], label: string, run: () => void, o: BtnOpts = {}): HTMLButtonElement {
  if (!o.disabled) voice.push({ target: { label, aliases: o.aliases, primary: o.primary }, run });
  return h(
    "button",
    { type: "button", class: `btn ${o.cls ?? ""}`, "data-testid": o.testid, disabled: !!o.disabled, title: o.title, onclick: run, ...(o.attrs ?? {}) },
    label,
  );
}

export function flowView(app: App): HTMLElement {
  const rec = app.match!;
  const spec = rec.manifest_snapshot.flow!;
  const { state: s, skipped } = app.flow!;
  const ui = app.ui.flow;
  const active = rec.status === "active";
  const voice: VoiceAction[] = [];
  FC.syncWizard(ui, s);

  let body: Kid[];
  if (ui.tab === "players") body = playersTab(app, spec, s);
  else if (ui.tab === "stages") body = stagesTab(app, spec, s);
  else body = nowTab(app, spec, s, voice);
  app.flowVoiceTargets = ui.tab === "now" && active ? voice : [];

  return h(
    "main",
    { class: `page flow tab-${ui.tab}` },
    h(
      "header",
      { class: "topbar flow-top" },
      h("div", { class: "flow-status", "data-testid": "flow-status", role: "status" }, FC.statusLine(spec, s, rec.players)),
      active
        ? h("button", { type: "button", class: "btn ghost icon", "data-testid": "flow-undo", "aria-label": "Cofnij", title: "Cofnij", disabled: !rec.flow_state?.events.length, onclick: () => app.flowEvent({ type: "UNDO" }) }, "↩️")
        : null,
      h("button", { type: "button", class: "btn ghost icon", "data-testid": "flow-settings", "aria-label": "Ustawienia partii", title: "Ustawienia", onclick: () => app.flowSettings(true) }, "⚙️"),
    ),
    skipped.length ? h("p", { class: "warning", role: "status" }, `⚠️ Pominięto zdarzenia Asystenta niepasujące do zasad tej partii: ${skipped.length}.`) : null,
    body,
    bottomNav(app),
    ui.settingsOpen ? settingsPanel(app, spec, s) : null,
  );
}

// ---------- dolne zakładki ----------

function bottomNav(app: App): HTMLElement {
  const tab = app.ui.flow.tab;
  const item = (id: FC.FlowTab | "sheet", icon: string, label: string, run: () => void) =>
    h(
      "button",
      { type: "button", class: `nav-btn ${tab === id ? "on" : ""}`, "data-tab": id, "aria-current": tab === id ? "page" : undefined, onclick: run },
      h("span", { class: "nav-icon", "aria-hidden": "true" }, icon),
      h("span", null, label),
    );
  return h(
    "nav",
    { class: "bottom-nav", "aria-label": "Asystent" },
    item("now", "🧭", "Teraz", () => app.flowTab("now")),
    item("players", "👥", "Gracze", () => app.flowTab("players")),
    item("stages", "📋", "Etapy", () => app.flowTab("stages")),
    item("sheet", "🏁", "Arkusz", () => app.flowToSheet()),
  );
}

// ---------- wspólne kawałki ----------

function checklist(app: App, prefix: string, items: { key: string; label: string; hint?: string }[]): HTMLElement | null {
  if (!items.length) return null;
  const checks = app.ui.flow.checks;
  return h(
    "ul",
    { class: "checklist" },
    items.map((it) => {
      const key = `${prefix}:${it.key}`;
      const on = checks.includes(key);
      return h(
        "li",
        null,
        h(
          "button",
          {
            type: "button",
            class: `check ${on ? "on" : ""}`,
            "aria-pressed": String(on),
            "data-check": key,
            onclick: () => {
              app.ui.flow.checks = on ? checks.filter((k) => k !== key) : [...checks, key];
              app.render();
            },
          },
          h("span", { class: "box", "aria-hidden": "true" }, on ? "✓" : ""),
          h("span", null, it.label, it.hint ? h("div", { class: "muted small" }, it.hint) : null),
        ),
      );
    }),
  );
}

function stepper(app: App, c: VarCell, label: string): HTMLElement {
  return h(
    "div",
    { class: `var-row ${c.tone ? `tone-${c.tone}` : ""}`, "data-var": `${c.playerId ?? "stół"}:${c.def.id}` },
    h("span", { class: "var-label" }, label),
    h(
      "div",
      { class: "stepper" },
      h("button", { type: "button", class: "btn", disabled: !c.canDec, "aria-label": `${label}: −1`, onclick: () => app.flowEvent(FC.adjustEvent(c, -1)) }, "−"),
      h("span", { class: "step-value var-value", "data-testid": "var-value" }, c.text),
      h("button", { type: "button", class: "btn", disabled: !c.canInc, "aria-label": `${label}: +1`, onclick: () => app.flowEvent(FC.adjustEvent(c, 1)) }, "+"),
    ),
  );
}

function micButton(app: App): HTMLElement | null {
  if (!app.ui.voice.supported || app.match?.status !== "active") return null;
  const on = app.ui.flow.listening;
  return h(
    "button",
    {
      type: "button",
      class: `btn mic ${on ? "on" : ""}`,
      "data-testid": "flow-mic",
      "aria-label": on ? "Zatrzymaj komendę głosową" : "Komenda głosowa",
      "aria-pressed": String(on),
      onclick: () => app.startFlowVoice(),
    },
    on ? "■" : "🎤",
  );
}

/** Dolna strefa karty: mikrofon i główny przycisk (pod kciukiem). */
function cardActions(app: App, ...buttons: Kid[]): HTMLElement {
  return h("div", { class: "card-actions" }, micButton(app), buttons);
}

function progress(index: number, total: number): HTMLElement | null {
  if (total < 2) return null;
  return h(
    "div",
    { class: "progress", "data-testid": "flow-progress", "aria-label": `Krok ${index + 1} z ${total}` },
    Array.from({ length: total }, (_, i) => h("span", { class: `dot ${i === index ? "on" : i < index ? "done" : ""}` })),
    h("span", { class: "muted small" }, `Krok ${index + 1} z ${total}`),
  );
}

// ---------- zakładka Teraz ----------

function nowTab(app: App, spec: GameFlowSpec, s: FlowState, voice: VoiceAction[]): Kid[] {
  const rec = app.match!;
  const ui = app.ui.flow;
  if (rec.status !== "active") return [finishedCard(app, voice)];
  const nv = FC.nowView(spec, s, rec.flow_state!.events, ui);
  const go = (step: number) => () => {
    ui.step = step;
    app.render();
  };
  const back =
    nv.card.kind !== "action" && nv.index > 0
      ? h("button", { type: "button", class: "btn ghost small", "data-testid": "flow-back", onclick: go(nv.index - 1) }, "← Wstecz")
      : nv.card.kind !== "action" && nv.index === 0 && s.phase === "playing" && ui.closing
        ? h("button", { type: "button", class: "btn ghost small", "data-testid": "flow-back", onclick: () => app.flowClosing(false) }, "← Wróć do rundy")
        : null;
  const skip =
    s.phase === "setup" && nv.card.kind !== "setup_start"
      ? h("button", { type: "button", class: "btn ghost small", "data-testid": "flow-skip-setup", onclick: go(FC.setupStartIndex(spec, s)) }, "Pomiń przygotowanie »")
      : null;
  const last = nv.index === nv.total - 1;
  const next = go(nv.index + 1);
  const closeRound = () => app.closeRound(false);

  let card: Kid[];
  switch (nv.card.kind) {
    case "setup_checklist":
      card = [
        h("h2", null, "Przygotowanie"),
        checklist(app, "setup", spec.setup.filter((r) => r.kind === "checklist").map((r) => ({ key: r.id, label: r.label, hint: r.hint }))),
        cardActions(app, makeBtn(voice, "Gotowe, dalej →", next, { cls: "accent big wide", testid: "flow-next", primary: true })),
      ];
      break;
    case "setup_sum": {
      const rule = FC.sumRules(spec, s, rec.players).find((r) => r.ruleId === nv.card.ruleId)!;
      card = [
        h("h2", null, rule.label),
        rule.hint ? h("p", { class: "muted small" }, rule.hint) : null,
        rule.rows.map((row) =>
          h(
            "div",
            { class: "sum-player" },
            h("div", { class: "sum-head" }, h("b", null, row.name), h("span", { class: row.ok ? "ok" : "error", "data-testid": "sum-status" }, `${row.sum}/${rule.target}${row.ok ? " ✓" : ""}`)),
            row.cells.map((c) => stepper(app, c, c.def.label)),
          ),
        ),
        cardActions(app, makeBtn(voice, "Dalej →", next, { cls: "accent big wide", testid: "flow-next", primary: true })),
      ];
      break;
    }
    case "setup_start": {
      const problems = setupProblems(spec, s);
      const multi = s.player_ids.length > 1;
      card = [
        h("h2", null, multi ? "Kto zaczyna?" : "Gotowe?"),
        problems.length
          ? h("p", { class: "warning", "data-testid": "setup-problems" }, `⚠️ ${problems[0].label}: ${rec.players.find((p) => p.id === problems[0].playerId)?.name ?? ""} ma ${problems[0].sum} z ${problems[0].target}.`)
          : null,
        multi
          ? h(
              "div",
              { class: "pick-grid" },
              rec.players.map((p) => makeBtn(voice, p.name, () => app.flowEvent(FC.startEvent(s, p.id)), { cls: "accent big", attrs: { "data-start-player": p.name } })),
              makeBtn(voice, "🎲 Losuj", () => app.flowEvent(FC.startEvent(s, FC.randomPlayer(s.player_ids))), { cls: "big", testid: "start-random", aliases: ["losuj", "losowo"] }),
            )
          : null,
        cardActions(app, multi ? null : makeBtn(voice, "▶ Zaczynamy", () => app.flowEvent(FC.startEvent(s)), { cls: "accent big wide", testid: "start-solo", primary: true, aliases: ["zaczynamy", "start"] })),
      ];
      break;
    }
    case "choose":
      card = chooseCard(app, spec, s, voice);
      break;
    case "action":
      card = actionCard(app, spec, s, voice);
      break;
    case "round_vars":
      card = [
        h("h2", null, `Koniec rundy ${s.round}: wpisz wyniki`),
        h("div", { class: "round-vars" }, rec.players.map((p) => h("div", { class: "var-player" }, h("b", null, p.name), FC.roundVars(spec).map((v) => stepper(app, FC.varCell(v, s, p.id), v.label))))),
        cardActions(app, last ? makeBtn(voice, FC.roundCloseLabel(spec, s), closeRound, { cls: "accent big wide", testid: "flow-close-round", primary: true, aliases: ["zamknij runde", "koniec rundy"] }) : makeBtn(voice, "Dalej →", next, { cls: "accent big wide", testid: "flow-next", primary: true })),
      ];
      break;
    case "round_checklist":
      card = [
        h("h2", null, `Koniec rundy ${s.round}`),
        checklist(app, `round${s.round}`, spec.end_of_round.map((t, i) => ({ key: String(i), label: t }))),
        cardActions(app, last ? makeBtn(voice, FC.roundCloseLabel(spec, s), closeRound, { cls: "accent big wide", testid: "flow-close-round", primary: true, aliases: ["zamknij runde", "koniec rundy"] }) : makeBtn(voice, "Gotowe, dalej →", next, { cls: "accent big wide", testid: "flow-next", primary: true })),
      ];
      break;
    case "round_question": {
      const plan = FC.endRoundPlan(spec, s);
      card = [
        h("h2", { class: "question", "data-testid": "end-question" }, plan.question),
        h(
          "div",
          { class: "answer-grid" },
          makeBtn(
            voice,
            "Nie, kolejna runda →",
            () => {
              if (plan.pickFirst) {
                ui.answer = "no";
                ui.step = nv.index + 1;
                app.render();
              } else app.closeRound(false);
            },
            { cls: "big", testid: "answer-no", aliases: ["nie", "kolejna runda", "dalej"] },
          ),
          makeBtn(voice, "Tak, koniec gry 🏁", () => app.closeRound(true), { cls: "accent big", testid: "answer-yes", aliases: ["tak", "koniec gry"] }),
        ),
        cardActions(app),
      ];
      break;
    }
    case "round_pick":
      card = [
        h("h2", null, "Kto zaczyna kolejną rundę?"),
        h("div", { class: "pick-grid" }, rec.players.map((p) => makeBtn(voice, p.name, () => app.closeRound(false, p.id), { cls: "accent big", attrs: { "data-next-player": p.name } }))),
        cardActions(app),
      ];
      break;
    case "end_vars": {
      const { global, player } = FC.correctionVars(spec, s);
      card = [
        h("h2", null, "Koniec gry: wpisz wyniki"),
        global.map((v) => stepper(app, FC.varCell(v, s, null), `Stół · ${v.label}`)),
        rec.players.map((p) => h("div", { class: "var-player" }, h("b", null, p.name), player.map((v) => stepper(app, FC.varCell(v, s, p.id), v.label)))),
        cardActions(app, makeBtn(voice, "Dalej →", next, { cls: "accent big wide", testid: "flow-next", primary: true })),
      ];
      break;
    }
    case "end_checklist":
      card = [
        h("h2", null, "Koniec gry"),
        checklist(app, "end", spec.end_of_game.map((t, i) => ({ key: String(i), label: t }))),
        cardActions(app, makeBtn(voice, "🏁 Przejdź do punktacji", () => app.finishFlow(), { cls: "accent big wide", testid: "flow-finish", primary: true, aliases: ["punktacja", "punkty"] })),
      ];
      break;
    case "finished":
      return [finishedCard(app, voice)];
  }
  return [
    h(
      "section",
      { class: "flow-now", "data-card": nv.card.kind },
      back || skip || nv.total > 1 ? h("div", { class: "card-top" }, back, progress(nv.index, nv.total), skip) : null,
      card,
    ),
  ];
}

function chooseCard(app: App, spec: GameFlowSpec, s: FlowState, voice: VoiceAction[]): Kid[] {
  const rec = app.match!;
  const ui = app.ui.flow;
  const simultaneous = spec.rounds.turn_order === "simultaneous";
  const actor = FC.actingPlayer(spec, s, ui.actor);
  const endTurn = FC.endTurnLabel(spec, s);
  return [
    simultaneous
      ? h(
          "div",
          { class: "seg-switch", role: "radiogroup", "aria-label": "Kto wykonuje akcję" },
          rec.players.map((p) =>
            h(
              "button",
              {
                type: "button",
                role: "radio",
                class: `seg ${p.id === actor ? "on" : ""}`,
                "aria-checked": String(p.id === actor),
                onclick: () => {
                  ui.actor = p.id;
                  app.render();
                },
              },
              p.name,
            ),
          ),
        )
      : h("h2", { class: "turn-player", "data-testid": "turn-player" }, rec.players.find((p) => p.id === actor)?.name ?? ""),
    h(
      "div",
      { class: `flow-actions ${spec.turn_actions.length > 3 ? "two" : "one"}` },
      FC.actionButtons(spec, s, ui.actor).map((a) => {
        const b = makeBtn(voice, a.label, () => app.flowEvent(a.event), { cls: "flow-action", disabled: a.disabled, attrs: { "data-action": a.id } });
        if (a.cost !== 1) b.appendChild(h("span", { class: "cost" }, FC.actionsWord(a.cost)));
        return b;
      }),
    ),
    cardActions(
      app,
      endTurn ? makeBtn(voice, endTurn, () => app.flowEvent({ type: "END_TURN" }), { cls: "big wide", testid: "flow-end-turn", primary: true, aliases: ["koniec tury", "pas"] }) : null,
      FC.canCloseRoundManually(spec, s) ? makeBtn(voice, "⏹ Koniec rundy", () => app.flowClosing(true), { cls: "big wide", testid: "flow-end-round", aliases: ["koniec rundy"] }) : null,
    ),
  ];
}

function actionCard(app: App, spec: GameFlowSpec, s: FlowState, voice: VoiceAction[]): Kid[] {
  const rec = app.match!;
  const card = FC.lastActionCard(spec, s, rec.players)!;
  const action = spec.turn_actions.find((a) => a.id === s.last_action!.actionId)!;
  const learning = app.settings.assistant_learning;
  return [
    h("h2", { "data-testid": "last-action" }, h("span", { class: "muted" }, `${card.playerName}: `), card.label),
    learning && action.steps.length ? h("ol", { class: "steps" }, action.steps.map((st) => h("li", null, st))) : null,
    card.triggers.length ? h("div", { class: "flow-checks" },
      h("small", { role: "status" }, "Sprawdzone · " + (s.last_action?.checked?.length ?? 0) + " / " + card.triggers.length),
      card.triggers.map((text, index) => {
        const checked = !!s.last_action?.checked?.includes(index);
        return makeBtn(voice, (checked ? "✓ " : "○ ") + text,
          () => app.flowEvent({ type: "CHECK_TRIGGER", index, checked: !checked }),
          { aliases: [text], attrs: { "aria-pressed": String(checked) } });
      })) : null,
    card.quick.length
      ? h(
          "div",
          { class: "quick" },
          card.quick.map((q) => makeBtn(voice, q.label, () => app.flowEvent(q.event), { cls: `big ${q.tone ? `tone-${q.tone}` : ""}`, disabled: q.disabled, title: q.current, attrs: { "data-quick": q.label } })),
        )
      : null,
    card.quick.length ? h("div", { class: "muted small", "data-testid": "quick-values" }, `${card.playerName}: ${[...new Set(card.quick.map((q) => q.current))].join(" · ")}`) : null,
    cardActions(app, makeBtn(voice, FC.actionNextLabel(spec, s, rec.players), () => app.closeActionCard(), { cls: "accent big wide", testid: "flow-next", primary: true, aliases: ["nastepny gracz", "koniec tury"] })),
  ];
}

function finishedCard(app: App, voice: VoiceAction[]): HTMLElement {
  return h(
    "section",
    { class: "flow-now", "data-card": "finished" },
    h("h2", null, "Gra zakończona"),
    h("p", null, "Asystent zakończył grę. Wartości są w arkuszu punktów."),
    cardActions(app, makeBtn(voice, "📋 Przejdź do arkusza", () => app.flowToSheet(), { cls: "accent big wide", primary: true })),
  );
}

// ---------- zakładka Gracze ----------

function playersTab(app: App, spec: GameFlowSpec, s: FlowState): Kid[] {
  const rec = app.match!;
  const { global, player } = FC.correctionVars(spec, s);
  const budget = spec.rounds.mode === "fixed_budget" && (s.phase === "playing" || s.phase === "round_end");
  const active = rec.status === "active";
  if (!global.length && !player.length && !budget) return [h("p", { class: "muted" }, "Ta gra nie ma zmiennych do śledzenia.")];
  return [
    h(
      "section",
      { class: "players-tab", "data-testid": "flow-vars" },
      h("h2", null, "Gracze"),
      active ? null : h("p", { class: "muted small" }, "Partia zakończona: wartości tylko do wglądu."),
      global.map((v) => stepper(app, FC.varCell(v, s, null), `Stół · ${v.label}`)),
      rec.players.map((p) =>
        h(
          "div",
          { class: "var-player" },
          h("b", null, p.name),
          player.map((v) => stepper(app, FC.varCell(v, s, p.id), v.label)),
          budget
            ? h(
                "div",
                { class: "var-row" },
                h("span", { class: "var-label" }, "Pozostałe akcje"),
                h(
                  "div",
                  { class: "stepper" },
                  h("button", { type: "button", class: "btn", disabled: (s.budgets[p.id] ?? 0) <= 0, "aria-label": `${p.name}: −1 akcja`, onclick: () => app.flowEvent({ type: "ADJUST_BUDGET", delta: -1, playerId: p.id }) }, "−"),
                  h("span", { class: "step-value" }, String(s.budgets[p.id] ?? 0)),
                  h("button", { type: "button", class: "btn", "aria-label": `${p.name}: +1 akcja`, onclick: () => app.flowEvent({ type: "ADJUST_BUDGET", delta: 1, playerId: p.id }) }, "+"),
                ),
              )
            : null,
        ),
      ),
    ),
  ];
}

// ---------- zakładka Etapy ----------

function stagesTab(app: App, spec: GameFlowSpec, s: FlowState): Kid[] {
  const rec = app.match!;
  const R = spec.rounds;
  const current = s.phase === "setup" ? "setup" : s.phase === "game_end" || s.phase === "finished" ? "end" : "rounds";
  const stage = (id: string, title: string, ...content: Kid[]) =>
    h("section", { class: `stage ${current === id ? "on" : ""}`, "data-stage": id }, h("h3", null, current === id ? "▶ " : "", title), content);
  const rounds =
    typeof R.count === "number"
      ? `${R.count} rund${R.budgets_per_round?.length ? ` · akcje na rundę: ${R.budgets_per_round.join(", ")}` : ""}`
      : "Rundy do końca gry (bez stałej liczby)";
  return [
    h("h2", null, rec.game_title),
    rec.patch_titles.length ? h("div", { class: "muted small" }, rec.patch_titles.join(" · ")) : null,
    stage("setup", "Przygotowanie", h("ul", null, spec.setup.map((r) => h("li", null, r.label)))),
    stage(
      "rounds",
      `Rundy${current === "rounds" ? ` (teraz: ${s.round})` : ""}`,
      h("p", { class: "muted small" }, rounds),
      spec.turn_actions.map((a) =>
        h("details", { class: "stage-action" }, h("summary", null, a.label), a.steps.length ? h("ol", null, a.steps.map((x) => h("li", null, x))) : null, a.triggers.length ? h("ul", { class: "triggers" }, a.triggers.map((t) => h("li", null, "💡 ", t))) : null),
      ),
      spec.end_of_round.length ? [h("b", null, "Koniec rundy"), h("ul", null, spec.end_of_round.map((t) => h("li", null, t)))] : null,
    ),
    stage("end", "Koniec gry", h("ul", null, spec.end_of_game.map((t) => h("li", null, t)))),
  ];
}

// ---------- ustawienia partii ----------

function settingsPanel(app: App, spec: GameFlowSpec, s: FlowState): HTMLElement {
  const st = app.settings;
  const close = () => app.flowSettings(false);
  const toggle = (label: string, value: boolean, testid: string, onChange: (v: boolean) => void) =>
    h(
      "label",
      { class: "setting" },
      h("span", null, label),
      h("input", { type: "checkbox", class: "switch", checked: value, "data-testid": testid, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }),
    );
  const canFinish = app.match?.status === "active" && ["playing", "round_end", "game_end"].includes(s.phase);
  return h(
    "div",
    { class: "sheet-backdrop", onclick: (e: Event) => e.target === e.currentTarget && close() },
    h(
      "div",
      { class: "sheet", role: "dialog", "aria-label": "Ustawienia partii", "data-testid": "flow-settings-panel" },
      h("div", { class: "sheet-head" }, h("div", null, h("b", null, "Ustawienia partii"), h("div", { class: "muted small" }, app.match!.game_title)), h("button", { type: "button", class: "btn ghost", "aria-label": "Zamknij", onclick: close }, "✕")),
      h(
        "div",
        { class: "seg-switch", role: "tablist", "aria-label": "Tryb Asystenta" },
        ([true, false] as const).map((v) =>
          h(
            "button",
            {
              type: "button",
              role: "tab",
              class: `seg ${st.assistant_learning === v ? "on" : ""}`,
              "aria-selected": String(st.assistant_learning === v),
              "data-testid": v ? "mode-learning" : "mode-expert",
              onclick: () => app.saveSettings({ ...st, assistant_learning: v }),
            },
            v ? "Uczę się zasad" : "Znam zasady",
          ),
        ),
      ),
      h("p", { class: "muted small" }, st.assistant_learning ? "Po każdej akcji karta z krokami i przypomnieniami." : "Akcja bez szybkich przycisków od razu przekazuje turę (1 kliknięcie)."),
      app.ui.flow.voiceOutSupported ? toggle("🔊 Lektor (czyta turę i przypomnienia)", st.assistant_voice_out, "voice-out", (v) => app.saveSettings({ ...st, assistant_voice_out: v })) : null,
      toggle("Ciemny motyw", st.theme === "dark", "theme", (v) => app.saveSettings({ ...st, theme: v ? "dark" : "light" })),
      h(
        "div",
        { class: "row-actions wrap" },
        h("a", { class: "btn", href: "#/", "data-testid": "flow-home" }, "🏠 Biblioteka gier"),
        canFinish ? h("button", { type: "button", class: "btn danger", "data-testid": "flow-end-game", onclick: () => app.endGameNow() }, "🏁 Zakończ grę teraz") : null,
      ),
      spec.rounds.mode === "fixed_budget" ? h("p", { class: "muted tiny" }, "Korekta pozostałych akcji: zakładka 👥 Gracze.") : null,
    ),
  );
}
