// Ekran Asystenta Rozgrywki (telefon na stole): pasek rundy i tury, duże przyciski akcji,
// przypomnienia i szybkie korekty po akcji, zamykanie rundy, przejście do arkusza punktacji.
// Każde kliknięcie = jedno zdarzenie na szynie App.flowEvent() (zapis od razu, UNDO zawsze pod ręką).
import type { FlowState, GameFlowSpec } from "../engine/index.ts";
import * as FC from "./flowController.ts";
import type { VarCell } from "./flowController.ts";
import type { App } from "./main.ts";
import { h } from "./dom.ts";
import { header } from "./views.ts";

type Kid = Node | null | Kid[];

export function flowView(app: App): HTMLElement {
  const rec = app.match!;
  const spec = rec.manifest_snapshot.flow!;
  const { state: s, skipped } = app.flow!;
  const learning = app.settings.assistant_learning;
  const active = rec.status === "active";
  const learnSwitch = h(
    "div",
    { class: "seg-switch", role: "tablist", "aria-label": "Tryb Asystenta" },
    ([true, false] as const).map((v) =>
      h(
        "button",
        {
          type: "button",
          role: "tab",
          class: `seg ${learning === v ? "on" : ""}`,
          "aria-selected": String(learning === v),
          "data-testid": v ? "mode-learning" : "mode-expert",
          onclick: () => app.saveSettings({ ...app.settings, assistant_learning: v }),
        },
        v ? "Uczę się zasad" : "Znam zasady",
      ),
    ),
  );

  let body: Kid[];
  if (!active || s.phase === "finished") body = finishedBody(app);
  else if (s.phase === "setup") body = setupBody(app, spec, s);
  else if (s.phase === "game_end") body = gameEndBody(app, spec, s);
  else if (s.phase === "round_end" || app.ui.flow.closing) body = roundEndBody(app, spec, s);
  else body = playingBody(app, spec, s, learning);

  return h(
    "main",
    { class: "page flow" },
    // Pasek rundy i tury w przyklejonym nagłówku: widoczny także po przewinięciu.
    header(app, rec.game_title, "#/", h("div", { class: "flow-status", "data-testid": "flow-status", role: "status" }, FC.statusLine(spec, s, rec.players))),
    learnSwitch,
    rec.patch_titles.length ? h("div", { class: "muted small" }, rec.patch_titles.join(" · ")) : null,
    skipped.length
      ? h("p", { class: "warning", role: "status" }, `⚠️ Pominięto zdarzenia Asystenta niepasujące do zasad tej partii: ${skipped.length}.`)
      : null,
    body,
    h(
      "div",
      { class: "sticky-actions" },
      active
        ? h(
            "button",
            { type: "button", class: "btn", "data-testid": "flow-undo", disabled: !rec.flow_state?.events.length, onclick: () => app.flowEvent({ type: "UNDO" }) },
            "↶ Cofnij",
          )
        : null,
      h("button", { type: "button", class: "btn wide", "data-testid": "flow-to-sheet", onclick: () => app.flowToSheet() }, "📋 Arkusz punktów"),
    ),
  );
}

// ---------- przygotowanie ----------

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

function setupBody(app: App, spec: GameFlowSpec, s: FlowState): Kid[] {
  const rec = app.match!;
  const items = spec.setup.filter((r) => r.kind === "checklist").map((r) => ({ key: r.id, label: r.label, hint: r.hint }));
  const sums = FC.sumRules(spec, s, rec.players);
  const multi = s.player_ids.length > 1;
  return [
    h("section", null, h("h2", null, "Przygotowanie"), checklist(app, "setup", items)),
    sums.map((rule) =>
      h(
        "section",
        { class: "card", "data-rule": rule.ruleId },
        h("b", null, rule.label),
        rule.hint ? h("div", { class: "muted small" }, rule.hint) : null,
        rule.rows.map((row) =>
          h(
            "div",
            { class: "sum-player" },
            h("div", { class: "sum-head" }, h("b", null, row.name), h("span", { class: row.ok ? "ok" : "error", "data-testid": "sum-status" }, `${row.sum}/${rule.target}${row.ok ? " ✓" : ""}`)),
            row.cells.map((c) => stepper(app, c, c.def.label)),
          ),
        ),
      ),
    ),
    h(
      "section",
      null,
      h("h2", null, multi ? "Kto zaczyna?" : "Gotowe?"),
      h(
        "div",
        { class: "pick-grid" },
        multi
          ? [
              rec.players.map((p) =>
                h("button", { type: "button", class: "btn accent", "data-start-player": p.name, onclick: () => app.flowEvent(FC.startEvent(s, p.id)) }, p.name),
              ),
              h("button", { type: "button", class: "btn", "data-testid": "start-random", onclick: () => app.flowEvent(FC.startEvent(s, FC.randomPlayer(s.player_ids))) }, "🎲 Losuj"),
            ]
          : h("button", { type: "button", class: "btn accent wide", "data-testid": "start-solo", onclick: () => app.flowEvent(FC.startEvent(s)) }, "▶ Zaczynamy"),
      ),
    ),
  ];
}

// ---------- runda ----------

function playingBody(app: App, spec: GameFlowSpec, s: FlowState, learning: boolean): Kid[] {
  const rec = app.match!;
  const simultaneous = spec.rounds.turn_order === "simultaneous";
  const actor = FC.actingPlayer(spec, s, app.ui.flow.actor);
  const last = FC.lastActionCard(spec, s, rec.players);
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
                  app.ui.flow.actor = p.id;
                  app.render();
                },
              },
              p.name,
            ),
          ),
        )
      : h("div", { class: "turn-player", "data-testid": "turn-player" }, rec.players.find((p) => p.id === actor)?.name ?? ""),
    h(
      "section",
      { class: `flow-actions ${learning ? "learning" : ""}` },
      FC.actionButtons(spec, s, app.ui.flow.actor).map((a) =>
        h(
          "button",
          { type: "button", class: "flow-action", "data-action": a.id, disabled: a.disabled, onclick: () => app.flowEvent(a.event) },
          h("b", null, a.label),
          a.cost !== 1 ? h("span", { class: "cost" }, FC.actionsWord(a.cost)) : null,
          learning && a.steps.length ? h("ol", { class: "steps" }, a.steps.map((st) => h("li", null, st))) : null,
        ),
      ),
    ),
    last ? lastActionBody(app, last) : null,
    h(
      "div",
      { class: "row-actions wrap" },
      endTurn ? h("button", { type: "button", class: "btn wide", "data-testid": "flow-end-turn", onclick: () => app.flowEvent({ type: "END_TURN" }) }, endTurn) : null,
      FC.canCloseRoundManually(spec, s)
        ? h(
            "button",
            {
              type: "button",
              class: "btn wide",
              "data-testid": "flow-end-round",
              onclick: () => {
                app.ui.flow.closing = true;
                app.render();
              },
            },
            "⏹ Koniec rundy",
          )
        : null,
    ),
    corrections(app, spec, s, false),
  ];
}

function lastActionBody(app: App, last: FC.LastActionCard): HTMLElement {
  return h(
    "section",
    { class: "card last-action", "data-testid": "last-action" },
    h("div", null, h("b", null, last.playerName), `: ${last.label}`),
    last.triggers.length ? h("ul", { class: "triggers" }, last.triggers.map((t) => h("li", null, "💡 ", t))) : null,
    last.quick.length
      ? h(
          "div",
          { class: "quick" },
          last.quick.map((q) =>
            h(
              "button",
              { type: "button", class: `btn small ${q.tone ? `tone-${q.tone}` : ""}`, "data-quick": q.label, title: q.current, disabled: q.disabled, onclick: () => app.flowEvent(q.event) },
              q.label,
            ),
          ),
        )
      : null,
    last.quick.length ? h("div", { class: "muted tiny" }, `${last.playerName}: ${[...new Set(last.quick.map((q) => q.current))].join(" · ")}`) : null,
  );
}

/** Korekty zmiennych w dowolnej chwili (zwinięte w trakcie rundy, rozwinięte na końcu gry). */
function corrections(app: App, spec: GameFlowSpec, s: FlowState, open: boolean): HTMLElement | null {
  const rec = app.match!;
  const { global, player } = FC.correctionVars(spec, s);
  const budget = spec.rounds.mode === "fixed_budget" && (s.phase === "playing" || s.phase === "round_end");
  if (!global.length && !player.length && !budget) return null;
  return h(
    "details",
    {
      class: "corrections",
      open: open || app.ui.flow.varsOpen,
      "data-testid": "flow-vars",
      // Stan rozwinięcia przetrwa przerysowanie po każdym kliknięciu −/+.
      ontoggle: (e: Event) => {
        if (!open) app.ui.flow.varsOpen = (e.target as HTMLDetailsElement).open;
      },
    },
    h("summary", null, "Korekty zmiennych"),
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
  );
}

function roundEndBody(app: App, spec: GameFlowSpec, s: FlowState): Kid[] {
  const rec = app.match!;
  const vars = FC.roundVars(spec);
  const manual = s.phase === "playing";
  return [
    h("h2", null, `Koniec rundy ${s.round}`),
    checklist(app, `round${s.round}`, spec.end_of_round.map((t, i) => ({ key: String(i), label: t }))),
    vars.length
      ? h(
          "section",
          { class: "round-vars" },
          rec.players.map((p) => h("div", { class: "var-player" }, h("b", null, p.name), vars.map((v) => stepper(app, FC.varCell(v, s, p.id), v.label)))),
        )
      : null,
    h(
      "div",
      { class: "row-actions wrap" },
      manual
        ? h(
            "button",
            {
              type: "button",
              class: "btn",
              onclick: () => {
                app.ui.flow.closing = false;
                app.render();
              },
            },
            "← Wróć do rundy",
          )
        : null,
      h("button", { type: "button", class: "btn accent wide", "data-testid": "flow-close-round", onclick: () => app.closeRound() }, "✓ Zamknij rundę"),
    ),
  ];
}

function gameEndBody(app: App, spec: GameFlowSpec, s: FlowState): Kid[] {
  return [
    h("h2", null, "Koniec gry"),
    checklist(app, "end", spec.end_of_game.map((t, i) => ({ key: String(i), label: t }))),
    corrections(app, spec, s, true),
    h(
      "div",
      { class: "row-actions" },
      h("button", { type: "button", class: "btn accent wide", "data-testid": "flow-finish", onclick: () => app.finishFlow() }, "🏁 Przejdź do punktacji"),
    ),
  ];
}

function finishedBody(app: App): Kid[] {
  return [
    h(
      "section",
      { class: "card center" },
      h("p", null, "Asystent zakończył grę. Wartości są w arkuszu punktów."),
      h("button", { type: "button", class: "btn accent wide", onclick: () => app.flowToSheet() }, "📋 Przejdź do arkusza"),
    ),
  ];
}
