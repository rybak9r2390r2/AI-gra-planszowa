import { MANUAL_ROW_ID } from "../engine/index.ts";
import type { GameManifest, MatchResult, Row, RulePatch } from "../engine/index.ts";
import type { App } from "./main.ts";
import { control, flushBuffer, initialBuffer } from "./controls.ts";
import type { Editor } from "./controls.ts";
import { h } from "./dom.ts";
import { fmtPoints, playersLabel, summarize } from "./format.ts";
import * as M from "./match.ts";
import { resumeHref } from "./flowController.ts";
import { GUIDES } from "../games/guides.ts";
import { birdBanner } from "./birdBanner.ts";
import { guideTile } from "./guideView.ts";

const MANUAL_STEP: Pick<Row, "id" | "label" | "hint"> = {
  id: MANUAL_ROW_ID,
  label: "Korekty ręczne",
  hint: "Efekty specjalne i nietypowe karty: dodatnie lub ujemne punkty z notatką.",
};

export function header(app: App, title: string, back?: string, extra?: Node | null): HTMLElement {
  return h(
    "header",
    { class: "topbar" },
    back ? h("a", { class: "btn ghost", href: back, "aria-label": "Wstecz" }, "←") : h("span", { class: "logo" }, "🎲"),
    h("h1", null, title),
    extra ?? null,
    app.ui.updateReady && !app.inActiveMatch()
      ? h("button", { class: "btn accent small", onclick: () => app.applyUpdate() }, "Aktualizuj")
      : null,
  );
}

// ======================= Ekran główny =======================

export function homeView(app: App): HTMLElement {
  const active = app.matches.filter((m) => m.status === "active");
  const finished = app.matches.filter((m) => m.status === "finished");
  const s = app.settings;
  return h(
    "main",
    { class: "page lobby" },
    header(app, "Przy stole", undefined, h("div",{class:"lobby-tools"},
      h("a",{href:"#/import-data"},"Importuj"),
      h("a",{href:"#/ai/new",class:"btn accent small","data-testid":"add-game"},"＋ Dodaj grę"))),
    active.length
      ? h(
          "section",
          null,
          h("h2", null, "Trwające partie"),
          active.map((m) =>
            h(
              "a",
              { class: "card link", href: resumeHref(m), "data-testid": "resume" },
              h("b", null, m.game_title, M.hasAssistant(m) ? h("span", { class: "muted small" }, " · 🧭 Asystent") : null),
              h("span", { class: "muted" }, ` · ${m.players.map((p) => p.name).join(", ")}`),
              h("div", { class: "muted small" }, `Wznów · ${new Date(m.updated_at).toLocaleString("pl-PL")}`),
            ),
          ),
        )
      : null,
    h(
      "section",
      null,
      h("a",{class:"bird-banner",href:"#/guide/wingspan","data-guide":"wingspan"},birdBanner(),
        h("div",{class:"banner-copy"},h("small",null,"GRA PRZY STOLE"),h("strong",null,"Na Skrzydłach"),
        h("p",null,"Instrukcja, asystent z planszami graczy lub dziennik partii na PC."),
        h("b",null,"Otwórz grę  →"))),
      h("h2", null, "Pozostałe przewodniki"),
      h("div", { class: "g-tiles" }, GUIDES.filter(g=>g.id!=="wingspan").map(guideTile)),
    ),
    h(
      "section",
      null,
      h("h2", null, "Biblioteka gier"),
      h(
        "div",
        { class: "grid" },
        app.games.map((g) =>
          h(
            "div",
            { class: "card game" },
            h(
              "a",
              { class: "game-link", href: `#/new/${encodeURIComponent(g.meta.game_id)}`, "data-game": g.meta.game_id },
              h("b", null, g.meta.title),
              h("div", { class: "muted small" }, `${playersLabel(g.meta.players.min, g.meta.players.max)} · ${g.rows.length} kategorii`),
            ),
            h("a", { class: "gear", href: `#/game/${encodeURIComponent(g.meta.game_id)}`, title: "Szablon i nakładki", "aria-label": `Zarządzaj: ${g.meta.title}`, "data-manage": g.meta.game_id }, "⚙"),
          ),
        ),
      ),
    ),
    finished.length
      ? h(
          "section",
          null,
          h("h2", null, "Historia"),
          finished.slice(0, 30).map((m) => {
            const r = M.calculate(m);
            const winner = r.ranking[0];
            const name = m.players.find((p) => p.id === winner?.player_id)?.name ?? "";
            return h(
              "a",
              { class: "card link", href: `#/results/${m.match_id}` },
              h("b", null, m.game_title),
              h("span", { class: "muted" }, ` · ${m.date}`),
              h("div", { class: "small" }, `🏆 ${name} (${winner?.total ?? 0} pkt) · ${m.players.length} graczy`),
              m.patch_titles.length ? h("div", { class: "muted small" }, m.patch_titles.join(", ")) : null,
            );
          }),
        )
      : null,
    h(
      "section",
      null,
      h("h2", null, "Twoje dane"),
      h(
        "div",
        { class: "row-actions wrap" },
        h("a", { class: "btn", href: "#/stats", "data-testid": "open-stats" }, "📊 Statystyki"),
        h("button", { type: "button", class: "btn", "data-testid": "export-backup", onclick: () => app.exportBackup() }, "⬇ Kopia zapasowa"),
        h("a", { class: "btn", href: "#/import-data", "data-testid": "open-import" }, "⬆ Import pliku / linku"),
      ),
      h("div", { class: "muted tiny" }, "Kopia zapasowa zawiera gry, nakładki, historię i graczy. Nigdy nie zawiera klucza API."),
    ),
    h(
      "section",
      null,
      h("h2", null, "Ustawienia"),
      settingToggle("Tryb „Bez spoilerów” (ukryj sumy do końca)", s.no_spoilers, (v) => app.saveSettings({ ...s, no_spoilers: v })),
      settingToggle("Nie wygaszaj ekranu podczas partii", s.wake_lock, (v) => app.saveSettings({ ...s, wake_lock: v })),
      settingToggle("Ciemny motyw", s.theme === "dark", (v) => app.saveSettings({ ...s, theme: v ? "dark" : "light" })),
      h("a", { class: "setting", href: "#/nfc", "data-testid": "open-nfc" }, h("span", null, "Test naklejek NFC"), h("span", { class: "muted" }, "→")),
    ),
    h("footer", { class: "muted small center" }, location.protocol==="file:" ? "Wersja lokalna · zapis w tej przeglądarce" : app.ui.offlineReady ? "✓ Działa offline" : "Przygotowywanie trybu offline…"),
  );
}

function settingToggle(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
  return h(
    "label",
    { class: "setting" },
    h("span", null, label),
    h("input", { type: "checkbox", class: "switch", checked: value, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }),
  );
}

// ======================= Nowa partia =======================

export function setupView(app: App): HTMLElement {
  const st = app.ui.setup!;
  const game = st.game;
  /** Gra ma Przewodnik z planszą, który sam przekaże punkty. */
  const guide = GUIDES.find((g) => g.end.kind === "score" && g.end.fill && g.id === game.meta.game_id.split("-")[0]);
  let composed: GameManifest | null = null;
  let composeError = "";
  try {
    composed = M.composeFor(game, st.selected, st.patches);
  } catch (e) {
    composeError = (e as Error).message;
  }
  const limits = composed?.meta.players ?? game.meta.players;
  const groups = new Map<string, RulePatch[]>();
  const loose: RulePatch[] = [];
  for (const p of st.patches) {
    if (p.exclusive_group) groups.set(p.exclusive_group, [...(groups.get(p.exclusive_group) ?? []), p]);
    else loose.push(p);
  }
  const rerender = () => app.render();
  const usedNames = new Set(st.players.map((p) => p.name.trim().toLowerCase()));

  return h(
    "main",
    { class: "page" },
    header(app, game.meta.title, "#/", h("a", { class: "btn ghost small", href: `#/game/${encodeURIComponent(game.meta.game_id)}`, "aria-label": "Szablon i nakładki" }, "⚙")),
    game.meta.source_notes ? h("p", { class: "muted small" }, game.meta.source_notes) : null,
    st.patches.length
      ? h(
          "section",
          null,
          h("h2", null, "Warianty i dodatki"),
          [...groups.entries()].map(([g, list]) =>
            h(
              "div",
              { class: "radio-group", role: "radiogroup", "aria-label": g },
              list.map((p) =>
                h(
                  "button",
                  {
                    type: "button",
                    class: `seg ${st.selected.includes(p.patch_id) ? "on" : ""}`,
                    role: "radio",
                    "aria-checked": String(st.selected.includes(p.patch_id)),
                    onclick: () => {
                      st.selected = M.togglePatch(st.selected, p, st.patches);
                      rerender();
                    },
                  },
                  p.title,
                ),
              ),
            ),
          ),
          loose.map((p) =>
            h(
              "label",
              { class: "setting" },
              h("span", null, p.title, p.type === "solo" ? h("span", { class: "muted" }, " (1 gracz)") : null),
              h("input", {
                type: "checkbox",
                class: "switch",
                "data-patch": p.patch_id,
                checked: st.selected.includes(p.patch_id),
                onchange: () => {
                  st.selected = M.togglePatch(st.selected, p, st.patches);
                  rerender();
                },
              }),
            ),
          ),
        )
      : null,
    h(
      "section",
      null,
      h("h2", null, `Gracze `, h("span", { class: "muted small" }, `(${playersLabel(limits.min, limits.max)})`)),
      st.players.map((pl, i) =>
        h(
          "div",
          { class: "player-input" },
          h("input", {
            type: "text",
            value: pl.name,
            placeholder: `Gracz ${i + 1}`,
            maxlength: "24",
            "aria-label": `Imię gracza ${i + 1}`,
            oninput: (e: Event) => {
              pl.name = (e.target as HTMLInputElement).value;
            },
          }),
          h(
            "button",
            {
              type: "button",
              class: "btn ghost",
              "aria-label": "Usuń gracza",
              onclick: () => {
                st.players.splice(i, 1);
                rerender();
              },
            },
            "✕",
          ),
        ),
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn",
          disabled: st.players.length >= limits.max,
          onclick: () => {
            st.players.push({ id: M.newId("p"), name: "" });
            rerender();
          },
        },
        "+ Dodaj gracza",
      ),
      app.knownPlayers.length
        ? h(
            "div",
            { class: "chips" },
            h("span", { class: "muted small" }, "Stała ekipa: "),
            app.knownPlayers
              .filter((k) => !usedNames.has(k.name.toLowerCase()))
              .slice(0, 12)
              .map((k) =>
                h(
                  "button",
                  {
                    type: "button",
                    class: "chip",
                    disabled: st.players.length >= limits.max && !st.players.some((p) => !p.name.trim()),
                    onclick: () => {
                      const empty = st.players.find((p) => !p.name.trim());
                      if (empty) empty.name = k.name;
                      else st.players.push({ id: M.newId("p"), name: k.name });
                      rerender();
                    },
                  },
                  `+ ${k.name}`,
                ),
              ),
          )
        : null,
    ),
    composeError || st.error ? h("p", { class: "error", role: "alert" }, composeError || st.error) : null,
    h(
      "div",
      { class: `sticky-actions ${guide ? "stack" : ""}` },
      composed?.flow
        ? [
            h("button", { type: "button", class: "btn", "data-testid": "start", onclick: () => app.startMatch(false) }, "Tylko policz punkty"),
            h("button", { type: "button", class: `btn ${guide ? "" : "accent wide"}`, "data-testid": "start-assistant", onclick: () => app.startMatch(true) }, guide ? "Asystent" : "🧭 Zagraj z Asystentem"),
            guide ? h("a", { class: "btn accent wide", "data-testid": "start-guide", href: `#/guide/${guide.id}` }, "Zagraj z planszą") : null,
          ]
        : h("button", { type: "button", class: "btn accent wide", "data-testid": "start", disabled: !composed, onclick: () => app.startMatch(false) }, "▶ Rozpocznij partię"),
    ),
  );
}

// ======================= Gra =======================

interface StepRow {
  row: Row | null; // null = korekty ręczne
  id: string;
  label: string;
  hint?: string;
  group?: string;
}

function stepRows(m: GameManifest): StepRow[] {
  const rows: StepRow[] = m.rows.map((r) => ({ row: r, id: r.id, label: r.label, hint: r.hint, group: r.group }));
  if (m.manual_bonus.enabled) rows.push({ row: null, ...MANUAL_STEP, label: m.manual_bonus.label || MANUAL_STEP.label });
  return rows;
}

export function playView(app: App): HTMLElement {
  const rec = app.match!;
  const res = app.result!;
  const rows = stepRows(rec.manifest_snapshot);
  const mode = app.settings.view_mode;
  const showTotals = !app.settings.no_spoilers;
  const viewSwitch = h(
    "div",
    { class: "seg-switch", role: "tablist" },
    (["step", "table"] as const).map((v) =>
      h(
        "button",
        {
          type: "button",
          role: "tab",
          class: `seg ${mode === v ? "on" : ""}`,
          "aria-selected": String(mode === v),
          onclick: () => app.saveSettings({ ...app.settings, view_mode: v }),
        },
        v === "step" ? "Krok po kroku" : "Tabela",
      ),
    ),
  );

  return h(
    "main",
    { class: `page play ${mode}` },
    header(app, rec.game_title, "#/", viewSwitch),
    rec.patch_titles.length ? h("div", { class: "muted small" }, rec.patch_titles.join(" · ")) : null,
    rec.status === "active" && resumeHref(rec).startsWith("#/assist/")
      ? h("a", { class: "btn small back-assistant", href: `#/assist/${rec.match_id}`, "data-testid": "back-to-assistant" }, "🧭 Wróć do Asystenta")
      : null,
    res.warnings.map((w) => h("p", { class: "warning", role: "status" }, "⚠️ ", w)),
    mode === "step" ? stepBody(app, rows) : tableBody(app, rows, showTotals),
    mode === "step" && showTotals
      ? h(
          "div",
          { class: "totals-bar", "data-testid": "totals" },
          rec.players.map((p) => h("span", null, `${p.name}: `, h("b", null, String(res.totals[p.id])))),
        )
      : null,
    voiceBar(app),
    h(
      "div",
      { class: "sticky-actions" },
      app.ui.voice.supported
        ? h(
            "button",
            {
              type: "button",
              class: `btn mic ${app.ui.voice.listening ? "on" : ""}`,
              "aria-label": app.ui.voice.listening ? "Zatrzymaj dyktowanie" : "Dyktuj wynik",
              "aria-pressed": String(app.ui.voice.listening),
              "data-testid": "mic",
              onclick: () => app.startVoice(),
            },
            app.ui.voice.listening ? "■" : "🎤",
          )
        : null,
      h("a", { class: "btn accent wide", href: `#/results/${rec.match_id}`, "data-testid": "reveal" }, "🏆 Podlicz i pokaż wyniki!"),
    ),
    app.ui.sheet ? sheet(app) : null,
  );
}

/** Żółty pasek podglądu dyktowania: nic nie trafia do wyników bez zatwierdzenia. */
function voiceBar(app: App): HTMLElement | null {
  const v = app.ui.voice;
  if (!v.listening && !v.pending && !v.error && !v.heard) return null;
  return h(
    "div",
    { class: "voice-bar", role: "status", "aria-live": "polite", "data-testid": "voice-bar" },
    v.listening && !v.pending ? h("div", null, "🎤 Słucham… ", h("i", { "data-voice-live": "" }, v.heard || "powiedz np. „Ania 14” albo „ptaki 38”")) : null,
    v.pending
      ? [
          h("div", { class: "small" }, `„${v.heard}”`),
          h("div", { class: "voice-preview", "data-testid": "voice-preview" }, h("b", null, v.pending.label), `: ${v.pending.preview} → ${v.pending.points} pkt`),
          h(
            "div",
            { class: "row-actions" },
            h("button", { type: "button", class: "btn", onclick: () => app.cancelVoice() }, "✕ Odrzuć"),
            h("button", { type: "button", class: "btn accent wide", "data-testid": "voice-confirm", onclick: () => app.confirmVoice() }, "✓ Zatwierdź"),
          ),
        ]
      : null,
    v.error && !v.pending
      ? h(
          "div",
          { class: "voice-error" },
          v.heard ? h("div", { class: "small" }, `„${v.heard}”`) : null,
          h("span", { "data-testid": "voice-error" }, v.error),
          h("button", { type: "button", class: "btn ghost small", onclick: () => app.cancelVoice() }, "✕"),
        )
      : null,
  );
}

function stepBody(app: App, rows: StepRow[]): HTMLElement {
  const rec = app.match!;
  const res = app.result!;
  const i = Math.min(app.ui.step, rows.length - 1);
  const cur = rows[i];
  const go = (n: number) => {
    app.ui.step = Math.max(0, Math.min(rows.length - 1, n));
    app.render();
  };
  return h(
    "section",
    { class: "step" },
    h(
      "div",
      { class: "step-nav" },
      h("button", { type: "button", class: "btn", disabled: i === 0, onclick: () => go(i - 1), "aria-label": "Poprzednia kategoria" }, "←"),
      h(
        "div",
        { class: "step-title" },
        cur.group ? h("div", { class: "muted small" }, cur.group) : null,
        h("h2", { "data-testid": "step-title" }, cur.label),
        h("div", { class: "muted small" }, `${i + 1} / ${rows.length}`),
      ),
      h("button", { type: "button", class: "btn", disabled: i === rows.length - 1, onclick: () => go(i + 1), "aria-label": "Następna kategoria" }, "→"),
    ),
    cur.hint ? h("p", { class: "hint" }, cur.hint) : null,
    h(
      "div",
      { class: "player-list" },
      rec.players.map((p) => {
        const pts = res.breakdown[p.id]?.[cur.id] ?? 0;
        const summary = cur.row ? summarize(cur.row, M.getInput(rec, p.id, cur.id)) : manualSummary(app, p.id);
        const badge = cur.row?.module === "majority_ranking" ? majorityBadge(app, cur.row, p.id) : "";
        return h(
          "button",
          {
            type: "button",
            class: "player-card",
            "data-player": p.name,
            onclick: () => (cur.row?.module === "boolean_bonus" ? app.update((r) => M.setInput(r, p.id, cur.id, M.getInput(r, p.id, cur.id) !== true)) : app.openSheet(p.id, cur.id)),
          },
          h("span", { class: "name" }, p.name),
          h("span", { class: "summary muted" }, summary, badge ? ` ${badge}` : ""),
          h("span", { class: "pts", "data-testid": "row-points" }, String(pts)),
        );
      }),
    ),
    i < rows.length - 1 ? h("button", { type: "button", class: "btn wide", onclick: () => go(i + 1) }, "Dalej →") : null,
  );
}

function manualSummary(app: App, pid: string): string {
  const list = app.match!.manual_bonuses?.[pid] ?? [];
  return list.length ? list.map((e) => fmtPoints(e.points)).join(" ") : "—";
}

function majorityBadge(app: App, row: Row, pid: string): string {
  const rec = app.match!;
  const v = M.asNumber(M.getInput(rec, pid, row.id));
  const threshold = typeof row.params.min_threshold === "number" ? row.params.min_threshold : 1;
  if (v < threshold) return "";
  const values = rec.players.map((p) => M.asNumber(M.getInput(rec, p.id, row.id))).filter((x) => x >= threshold);
  const better = values.filter((x) => x > v).length;
  const tied = values.filter((x) => x === v).length > 1;
  const bonus = (app.result!.breakdown[pid]?.[row.id] ?? 0) - M.asNumber(row.params.base_multiplier) * v;
  const medal = tied ? "⚖️ Remis" : ["🥇", "🥈", "🥉"][better] ?? `${better + 1}.`;
  return `${medal} ${fmtPoints(bonus)}`;
}

function tableBody(app: App, rows: StepRow[], showTotals: boolean): HTMLElement {
  const rec = app.match!;
  const res = app.result!;
  return h(
    "div",
    { class: "table-wrap" },
    h(
      "table",
      { class: "sheet-table" },
      h("thead", null, h("tr", null, h("th", null, ""), rec.players.map((p) => h("th", null, p.name)))),
      h(
        "tbody",
        null,
        rows.map((r) =>
          h(
            "tr",
            null,
            h("th", { scope: "row" }, r.label),
            rec.players.map((p) =>
              h(
                "td",
                {
                  "data-cell": `${p.name}:${r.id}`,
                  onclick: () => app.openSheet(p.id, r.id),
                },
                h("b", null, String(res.breakdown[p.id]?.[r.id] ?? 0)),
                h("div", { class: "muted tiny" }, r.row ? summarize(r.row, M.getInput(rec, p.id, r.id)) : manualSummary(app, p.id)),
              ),
            ),
          ),
        ),
      ),
      showTotals
        ? h(
            "tfoot",
            null,
            h("tr", null, h("th", null, "Suma"), rec.players.map((p) => h("td", { "data-total": p.name }, h("b", null, String(res.totals[p.id]))))),
          )
        : null,
    ),
  );
}

// ======================= Bottom Sheet =======================

function sheet(app: App): HTMLElement {
  const rec = app.match!;
  const res = app.result!;
  const { pid, rowId } = app.ui.sheet!;
  const player = rec.players.find((p) => p.id === pid)!;
  const rows = stepRows(rec.manifest_snapshot);
  const step = rows.find((r) => r.id === rowId)!;
  const row = step.row;
  const buf = { get: () => app.ui.buffer, set: (v: string) => (app.ui.buffer = v) };

  let body: Node;
  let currentSpec: Pick<Row, "module" | "params"> | null = null;
  let currentEditor: Editor | null = null;
  if (!row) {
    body = manualSheet(app, pid);
  } else if (row.module === "round_tracker") {
    body = roundSheet(app, pid, row, (spec, ed) => {
      currentSpec = spec;
      currentEditor = ed;
    });
  } else {
    currentSpec = row;
    currentEditor = { get: () => M.getInput(app.match!, pid, row.id), set: (v) => app.update((r) => M.setInput(r, pid, row.id, v)) };
    body = control(row, currentEditor, buf);
  }

  const idx = rec.players.findIndex((p) => p.id === pid);
  const nextPlayer = rec.players[(idx + 1) % rec.players.length];
  const flush = () => {
    if (currentSpec && currentEditor) flushBuffer(currentSpec, currentEditor, buf);
  };
  const pts = res.breakdown[pid]?.[rowId] ?? 0;
  const badge = row?.module === "majority_ranking" ? majorityBadge(app, row, pid) : "";

  return h(
    "div",
    { class: "sheet-backdrop", onclick: (e: Event) => e.target === e.currentTarget && (flush(), app.closeSheet()) },
    h(
      "div",
      { class: "sheet", role: "dialog", "aria-label": `${step.label}: ${player.name}` },
      h(
        "div",
        { class: "sheet-head" },
        h("div", null, h("b", { "data-testid": "sheet-player" }, player.name), h("div", { class: "muted small" }, step.label)),
        h("div", { class: "sheet-pts", "data-testid": "sheet-points" }, `${pts} pkt`, badge ? h("div", { class: "small" }, badge) : null),
        h("button", { type: "button", class: "btn ghost", "aria-label": "Zamknij", onclick: () => (flush(), app.closeSheet()) }, "✕"),
      ),
      step.hint ? h("p", { class: "hint small" }, step.hint) : null,
      body,
      h(
        "div",
        { class: "sheet-actions" },
        rec.players.length > 1
          ? h(
              "button",
              { type: "button", class: "btn wide", "data-testid": "next-player", onclick: () => (flush(), app.openSheet(nextPlayer.id, rowId)) },
              `Następny gracz ⇥ ${nextPlayer.name}`,
            )
          : null,
        h("button", { type: "button", class: "btn accent", "data-testid": "done", onclick: () => (flush(), app.closeSheet()) }, "Gotowe"),
      ),
    ),
  );
}

function roundSheet(app: App, pid: string, row: Row, expose: (spec: Pick<Row, "module" | "params">, ed: Editor) => void): HTMLElement {
  const rec = app.match!;
  const count = M.roundCount(rec, row);
  const dynamic = row.params.rounds === "dynamic";
  const r = Math.min(app.ui.round, dynamic ? count : count - 1);
  const subSpec = { module: row.params.sub_module ?? "direct_sum", params: row.params.sub_params ?? {} } as Pick<Row, "module" | "params">;
  const hasPenalty = !!row.params.penalty_module;
  const part = hasPenalty ? "main" : null;
  const mainEd: Editor = {
    get: () => M.getRoundPart(app.match!, pid, row, r, part),
    set: (v) => app.update((m) => M.setRoundEntry(m, pid, row, r, part, v)),
  };
  expose(subSpec, mainEd);
  const roundPts = app.result!.round_details[pid]?.[row.id] ?? [];
  const tabs = Array.from({ length: dynamic ? Math.max(count, r + 1) : count }, (_, i) => i);
  return h(
    "div",
    null,
    h(
      "div",
      { class: "round-tabs" },
      tabs.map((i) =>
        h(
          "button",
          {
            type: "button",
            class: `seg ${i === r ? "on" : ""}`,
            onclick: () => {
              app.ui.round = i;
              app.ui.buffer = initialBuffer(subSpec, M.getRoundPart(app.match!, pid, row, i, part));
              app.render();
            },
          },
          `${M.roundLabel(row, i)}`,
          h("small", null, ` ${roundPts[i] ?? 0}`),
        ),
      ),
      dynamic
        ? h(
            "button",
            {
              type: "button",
              class: "seg",
              "data-testid": "add-round",
              onclick: () => {
                app.ui.round = tabs.length;
                app.ui.buffer = "";
                app.render();
              },
            },
            "+ Dodaj rundę",
          )
        : null,
    ),
    h("div", { class: "muted small" }, hasPenalty ? "Punkty z muru" : M.roundLabel(row, r)),
    control(subSpec, mainEd, { get: () => app.ui.buffer, set: (v) => (app.ui.buffer = v) }),
    hasPenalty
      ? control(
          { module: row.params.penalty_module, params: row.params.penalty_params ?? {} },
          {
            get: () => M.getRoundPart(app.match!, pid, row, r, "penalty"),
            set: (v) => app.update((m) => M.setRoundEntry(m, pid, row, r, "penalty", v)),
          },
          { get: () => "", set: () => {} },
          "Zbite kafelki (podłoga)",
        )
      : null,
    h("div", { class: "muted center" }, `Ta runda: ${roundPts[r] ?? 0} pkt`),
  );
}

function manualSheet(app: App, pid: string): HTMLElement {
  const list = app.match!.manual_bonuses?.[pid] ?? [];
  const display = h("div", { class: "display" }, app.ui.buffer || "0");
  const keys = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "±", "0", "⌫"];
  const press = (k: string) => {
    let s = app.ui.buffer;
    if (k === "⌫") s = s.slice(0, -1);
    else if (k === "±") s = s.startsWith("-") ? s.slice(1) : `-${s}`;
    else if (s.replace("-", "").length < 4) s += k;
    app.ui.buffer = s;
    display.textContent = s || "0";
  };
  return h(
    "div",
    { class: "ctl" },
    h(
      "div",
      { class: "history" },
      list.length === 0 ? h("span", { class: "muted" }, "Brak korekt.") : null,
      list.map((e, i) =>
        h(
          "button",
          { type: "button", class: "chip", title: "Usuń", onclick: () => app.update((r) => M.removeManualBonus(r, pid, i)) },
          `${fmtPoints(e.points)}${e.note ? ` ${e.note}` : ""} ✕`,
        ),
      ),
    ),
    display,
    h("div", { class: "keypad" }, keys.map((k) => h("button", { type: "button", class: "key", "data-key": k, onclick: () => press(k) }, k))),
    h("input", {
      type: "text",
      placeholder: "Notatka (np. nazwa karty)",
      value: app.ui.manualNote,
      maxlength: "40",
      oninput: (e: Event) => (app.ui.manualNote = (e.target as HTMLInputElement).value),
    }),
    h(
      "button",
      {
        type: "button",
        class: "btn wide",
        onclick: () => {
          const n = Number(app.ui.buffer);
          if (!app.ui.buffer || app.ui.buffer === "-" || !Number.isFinite(n) || n === 0) return;
          const note = app.ui.manualNote;
          app.ui.buffer = "";
          app.ui.manualNote = "";
          app.update((r) => M.addManualBonus(r, pid, n, note));
        },
      },
      "+ Dodaj korektę",
    ),
  );
}

// ======================= Wyniki =======================

export function resultsView(app: App): HTMLElement {
  const rec = app.match!;
  const res = app.result!;
  const name = (pid: string) => rec.players.find((p) => p.id === pid)?.name ?? pid;
  const finished = rec.status === "finished";

  if (!finished && (res.needs_tie_breaker || app.ui.tieOpen)) {
    app.ui.tieOpen = true;
    return tieView(app, res, name);
  }

  const podium = res.ranking.filter((r) => r.place <= 3);
  const rows = stepRows(rec.manifest_snapshot);
  return h(
    "main",
    { class: "page results" },
    header(app, rec.game_title, finished ? "#/" : `#/play/${rec.match_id}`),
    h("div", { class: "muted small center" }, `${rec.date}${rec.patch_titles.length ? " · " + rec.patch_titles.join(", ") : ""}`),
    h(
      "section",
      { class: "podium", "data-testid": "podium" },
      podium.map((r) =>
        h(
          "div",
          { class: `place p${r.place}`, "data-place": String(r.place) },
          h("div", { class: "medal" }, ["🥇", "🥈", "🥉"][r.place - 1]),
          h("div", { class: "pname" }, name(r.player_id)),
          h("div", { class: "ptotal" }, `${r.total} pkt`),
        ),
      ),
    ),
    res.tied_player_ids.length > 1 && res.ranking.filter((r) => r.place === 1).length > 1
      ? h("p", { class: "center" }, "🤝 Wspólne zwycięstwo")
      : null,
    res.solo ? soloPanel(res) : null,
    h(
      "section",
      null,
      h("h2", null, "Ranking"),
      h(
        "ol",
        { class: "ranking", "data-testid": "ranking" },
        res.ranking.map((r) => h("li", { value: String(r.place) }, h("span", null, name(r.player_id)), h("b", null, `${r.total} pkt`))),
      ),
    ),
    h(
      "section",
      null,
      h("h2", null, "Szczegóły"),
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { class: "sheet-table" },
          h("thead", null, h("tr", null, h("th", null, ""), rec.players.map((p) => h("th", null, p.name)))),
          h(
            "tbody",
            null,
            rows.map((r) => h("tr", null, h("th", null, r.label), rec.players.map((p) => h("td", null, String(res.breakdown[p.id]?.[r.id] ?? 0))))),
          ),
          h("tfoot", null, h("tr", null, h("th", null, "Suma"), rec.players.map((p) => h("td", null, h("b", null, String(res.totals[p.id])))))),
        ),
      ),
    ),
    h(
      "section",
      { class: "card center" },
      app.ui.podium
        ? [
            h("img", { src: app.ui.podium.url, alt: `Karta podium: ${rec.game_title}`, class: "podium-img", "data-testid": "podium-img" }),
            h(
              "div",
              { class: "row-actions" },
              h("button", { type: "button", class: "btn", "data-testid": "podium-download", onclick: () => app.downloadBlob(app.ui.podium!.blob, app.ui.podium!.name) }, "⬇ Pobierz PNG"),
              h("button", { type: "button", class: "btn", onclick: () => app.sharePodium() }, "📤 Udostępnij"),
            ),
          ]
        : h("button", { type: "button", class: "btn wide", "data-testid": "podium-card", onclick: () => app.openPodium() }, "🖼 Karta podium (PNG)"),
    ),
    h(
      "div",
      { class: "sticky-actions" },
      finished
        ? [
            h("button", { type: "button", class: "btn", onclick: () => app.playAgain() }, "↻ Zagraj ponownie"),
            h("button", { type: "button", class: "btn ghost", onclick: () => app.deleteMatch() }, "Usuń"),
          ]
        : [
            h("a", { class: "btn", href: `#/play/${rec.match_id}` }, "← Popraw"),
            h("button", { type: "button", class: "btn accent wide", "data-testid": "finish", onclick: () => app.finishMatch() }, "✓ Zakończ i zapisz"),
          ],
    ),
  );
}

function soloPanel(res: MatchResult): HTMLElement {
  const s = res.solo!;
  return h(
    "section",
    { class: "card solo", "data-testid": "solo" },
    h("h2", null, "Tryb solo"),
    h("div", null, "Ranga: ", h("b", null, s.achieved ? s.achieved.label : "poniżej pierwszego progu")),
    s.next ? h("div", { class: "muted" }, `Do progu ${s.next.label}: brakuje ${s.next.min_score - s.score} pkt`) : h("div", null, "🏅 Najwyższy próg!"),
    s.personal_best !== undefined
      ? h("div", null, s.beat_personal_best ? `🎉 Nowy rekord! (poprzedni: ${s.personal_best})` : `Rekord osobisty: ${s.personal_best}`)
      : null,
  );
}

function tieView(app: App, res: MatchResult, name: (pid: string) => string): HTMLElement {
  const rec = app.match!;
  // Pokazujemy kryteria wpisywane ręcznie, o które silnik pytał (także już częściowo wypełnione).
  const asked = new Set([...res.missing_tie_breaker_ids, ...Object.keys(rec.tie_breaker_inputs ?? {})]);
  const tbs = rec.manifest_snapshot.rules.tie_breakers.filter((t) => !t.source_row_id && asked.has(t.id));
  const tied = res.tied_player_ids.length > 1 ? res.tied_player_ids : res.ranking.filter((r) => r.total === res.ranking[0].total).map((r) => r.player_id);
  return h(
    "main",
    { class: "page" },
    header(app, "Remis!", `#/play/${rec.match_id}`),
    h("p", { "data-testid": "tie-info" }, `${tied.map(name).join(", ")} mają po ${res.totals[tied[0]]} pkt. Uzupełnij kryterium remisu:`),
    tbs.map((tb) =>
      h(
        "section",
        { class: "card", "data-tb": tb.id },
        h("h2", null, tb.label, h("span", { class: "muted small" }, tb.direction === "lowest" ? " (mniej = lepiej)" : " (więcej = lepiej)")),
        tied.map((pid) =>
          h(
            "div",
            { class: "tie-player" },
            h("b", null, name(pid)),
            control(
              { module: "ratio_multiplier", params: {} },
              {
                get: () => rec.tie_breaker_inputs?.[tb.id]?.[pid] ?? 0,
                set: (v) => app.update((r) => M.setTieBreakerInput(r, tb.id, pid, M.asNumber(v))),
              },
              { get: () => "", set: () => {} },
            ),
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "sticky-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn accent wide",
          "data-testid": "resolve-tie",
          onclick: () => {
            app.ui.tieOpen = false;
            const filled = (r: M.MatchRecord) => {
              let out = r;
              for (const tb of tbs) for (const pid of tied) {
                if (out.tie_breaker_inputs?.[tb.id]?.[pid] === undefined) out = M.setTieBreakerInput(out, tb.id, pid, 0);
              }
              return out;
            };
            // Gdy wszystko było już wpisane, update() nic nie zmienia, więc renderujemy ręcznie.
            app.update(filled);
            app.render();
          },
        },
        "Rozstrzygnij",
      ),
    ),
  );
}
