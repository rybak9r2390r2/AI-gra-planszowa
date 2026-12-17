// Widoki Etapu 4: udostępnianie gry (link + QR + .json), import ze scalaniem, statystyki.
import type { ItemKind, MergeItem } from "../share/bundle.ts";
import type { App } from "./main.ts";
import { h } from "./dom.ts";

function topbar(title: string, back: string): HTMLElement {
  return h("header", { class: "topbar" }, h("a", { class: "btn ghost", href: back, "aria-label": "Wstecz" }, "←"), h("h1", null, title));
}

// ======================= Udostępnianie =======================

export function shareView(app: App): HTMLElement {
  const st = app.ui.share!;
  const qr = h("div", { class: "qr", "data-testid": "qr" });
  if (st.qrSvg) qr.innerHTML = st.qrSvg; // SVG wygenerowane lokalnie z naszego kodera (bez danych użytkownika w znacznikach)
  return h(
    "main",
    { class: "page" },
    topbar(`Udostępnij: ${st.game.meta.title}`, `#/game/${encodeURIComponent(st.game.meta.game_id)}`),
    h("p", { class: "muted small" }, `Szablon gry${st.patchCount ? ` z ${st.patchCount} nakładkami` : ""}. Bez serwera: wszystko jest zapisane w linku i kodzie QR.`),
    st.hasFlow ? h("p", { class: "muted small", "data-testid": "flow-note" }, "Link i kod QR zawierają tylko punktację. Przewodnik i Asystent Rozgrywki są w pliku .json.") : null,
    st.qrSvg
      ? h("section", { class: "card center" }, qr, h("div", { class: "muted small" }, `Zeskanuj aparatem telefonu · ${st.link.length} znaków`))
      : h("p", { class: "warning" }, st.qrError || "Generowanie kodu…"),
    h("textarea", { class: "mono", rows: 3, readonly: true, value: st.link, "data-testid": "share-link" }),
    h(
      "div",
      { class: "row-actions wrap" },
      h("button", { type: "button", class: "btn", "data-testid": "copy-link", onclick: () => app.copyText(st.link, "Link skopiowany.") }, "📋 Kopiuj link"),
      "share" in navigator
        ? h("button", { type: "button", class: "btn", onclick: () => navigator.share({ title: st.game.meta.title, text: `Szablon punktacji: ${st.game.meta.title}`, url: st.link }).catch(() => {}) }, "📤 Udostępnij")
        : null,
      h("button", { type: "button", class: "btn", "data-testid": "download-json", onclick: () => app.downloadGameJson() }, "⬇ Pobierz .json"),
    ),
  );
}

// ======================= Import i scalanie =======================

const KIND_LABEL: Record<ItemKind, string> = { game: "Gry", patch: "Nakładki", match: "Partie", player: "Gracze" };
const STATUS_LABEL = { new: "nowe", identical: "już masz", conflict: "różni się" } as const;

export function importDataView(app: App): HTMLElement {
  const st = app.ui.importer;
  const chooser = h(
    "section",
    { class: "card" },
    h("h2", null, "Skąd importować?"),
    h(
      "label",
      { class: "file-drop" },
      h("input", { type: "file", accept: "application/json,.json", "data-testid": "import-file", onchange: (e: Event) => app.importFile((e.target as HTMLInputElement).files?.[0]) }),
      h("span", null, "📄 Wybierz plik .json (gra lub kopia zapasowa)"),
    ),
    h(
      "div",
      { class: "player-input" },
      h("input", { type: "text", placeholder: "…albo wklej link z #import=", "data-testid": "import-link", value: st?.linkInput ?? "", oninput: (e: Event) => app.setImportLink((e.target as HTMLInputElement).value) }),
      h("button", { type: "button", class: "btn", onclick: () => app.importFromLinkInput() }, "Wczytaj"),
    ),
  );
  if (!st?.bundle) {
    return h("main", { class: "page" }, topbar("Import", "#/"), chooser, st?.error ? h("p", { class: "error", role: "alert", "data-testid": "import-error" }, st.error) : null);
  }
  const groups = (["game", "patch", "match", "player"] as ItemKind[]).map((k) => [k, st.plan.filter((i) => i.kind === k)] as const).filter(([, l]) => l.length);
  const conflicts = st.plan.filter((i) => i.status === "conflict").length;
  const adding = st.plan.filter((i) => i.decision === "add" || i.decision === "overwrite").length;
  return h(
    "main",
    { class: "page" },
    topbar(st.bundle.kind === "backup" ? "Import kopii zapasowej" : "Import gry", "#/"),
    h("p", { class: "muted small" }, `Źródło: ${st.source}${st.bundle.created_at ? ` · utworzono ${new Date(st.bundle.created_at).toLocaleString("pl-PL")}` : ""}`),
    st.warnings.length ? h("details", { class: "card" }, h("summary", { class: "small" }, `⚠️ Poprawki walidatora (${st.warnings.length})`), h("ul", { class: "small" }, st.warnings.map((w) => h("li", null, w)))) : null,
    conflicts
      ? h(
          "div",
          { class: "card" },
          h("b", null, `${conflicts} element(y) różnią się od Twoich.`),
          h("div", { class: "muted small" }, "Domyślnie zostawiamy Twoje wersje. Możesz nadpisać pojedynczo albo wszystkie."),
          h(
            "div",
            { class: "row-actions" },
            h("button", { type: "button", class: "btn small", onclick: () => app.setAllConflicts("skip") }, "Zostaw moje"),
            h("button", { type: "button", class: "btn small", "data-testid": "overwrite-all", onclick: () => app.setAllConflicts("overwrite") }, "Nadpisz wszystkie"),
          ),
        )
      : null,
    groups.map(([kind, list]) =>
      h(
        "section",
        null,
        h("h2", null, `${KIND_LABEL[kind]} (${list.length})`),
        list.map((i) => mergeRow(app, i)),
      ),
    ),
    h("details", { class: "card" }, h("summary", { class: "small" }, "Inny plik lub link"), chooser),
    st.error ? h("p", { class: "error", role: "alert", "data-testid": "import-error" }, st.error) : null,
    h(
      "div",
      { class: "sticky-actions" },
      h("button", { type: "button", class: "btn ghost", onclick: () => app.cancelImport() }, "Anuluj"),
      h("button", { type: "button", class: "btn accent wide", "data-testid": "do-import", disabled: adding === 0, onclick: () => app.runImport() }, adding ? `✓ Importuj (${adding})` : "Nic do zaimportowania"),
    ),
  );
}

function mergeRow(app: App, i: MergeItem): HTMLElement {
  return h(
    "div",
    { class: `merge-item ${i.status}`, "data-merge": `${i.kind}:${i.id}` },
    h("div", { class: "merge-title" }, h("b", null, i.title), i.detail ? h("div", { class: "muted tiny" }, i.detail) : null),
    h("span", { class: `badge-status ${i.status}` }, STATUS_LABEL[i.status]),
    i.status === "conflict"
      ? h(
          "select",
          { "aria-label": "Co zrobić", onchange: (e: Event) => app.setMergeDecision(i.kind, i.id, (e.target as HTMLSelectElement).value as "skip" | "overwrite") },
          h("option", { value: "skip", selected: i.decision === "skip" }, "zostaw moje"),
          h("option", { value: "overwrite", selected: i.decision === "overwrite" }, "nadpisz"),
        )
      : h("span", { class: "muted small" }, i.status === "new" ? "dodam" : "pominę"),
  );
}

// ======================= Statystyki =======================

export function statsView(app: App): HTMLElement {
  const st = app.ui.stats;
  const s = st.data!;
  const sel = (value: string, options: [string, string][], onChange: (v: string) => void, label: string) =>
    h("select", { "aria-label": label, onchange: (e: Event) => onChange((e.target as HTMLSelectElement).value) }, options.map(([v, l]) => h("option", { value: v, selected: v === value }, l)));
  return h(
    "main",
    { class: "page" },
    topbar("Statystyki", "#/"),
    h(
      "div",
      { class: "grid2" },
      sel(st.filter.game_id ?? "", [["", "Wszystkie gry"], ...s.all_games.map((g): [string, string] => [g.game_id, g.title])], (v) => app.setStatsFilter({ ...st.filter, game_id: v || undefined }), "Gra"),
      sel(st.filter.player ?? "", [["", "Wszyscy gracze"], ...s.all_players.map((p): [string, string] => [p, p])], (v) => app.setStatsFilter({ ...st.filter, player: v || undefined }), "Gracz"),
    ),
    s.matches === 0
      ? h("p", { class: "muted center", "data-testid": "stats-empty" }, "Brak zakończonych partii dla wybranych filtrów.")
      : [
          h("div", { class: "stat-cards" }, statCard("Partie", String(s.matches), "stat-matches"), statCard("Gracze", String(s.players.length)), statCard("Gry", String(s.games.length))),
          h("h2", null, "Gracze"),
          h(
            "div",
            { class: "table-wrap" },
            h(
              "table",
              { class: "sheet-table stats", "data-testid": "stats-players" },
              h("thead", null, h("tr", null, ["Gracz", "Partie", "Wygrane", "% wygr.", "Średnio", "Rekord"].map((t) => h("th", null, t)))),
              h(
                "tbody",
                null,
                s.players.map((p) =>
                  h(
                    "tr",
                    { "data-player-row": p.name },
                    h("th", { scope: "row" }, p.name),
                    h("td", null, String(p.played)),
                    h("td", null, String(p.wins)),
                    h("td", null, p.win_rate === null ? "—" : `${p.win_rate}%`),
                    h("td", null, String(p.avg)),
                    h("td", { title: p.best_game }, String(p.best)),
                  ),
                ),
              ),
            ),
          ),
          h("div", { class: "muted tiny" }, "Zwycięstwa liczą się w partiach z co najmniej dwoma graczami; remis o 1. miejsce to zwycięstwo każdego."),
          h("h2", null, "Gry"),
          h(
            "div",
            { class: "table-wrap" },
            h(
              "table",
              { class: "sheet-table stats" },
              h("thead", null, h("tr", null, ["Gra", "Partie", "Rekord", "Śr. zwycięzcy"].map((t) => h("th", null, t)))),
              h(
                "tbody",
                null,
                s.games.map((g) =>
                  h("tr", null, h("th", { scope: "row" }, g.title), h("td", null, String(g.played)), h("td", null, g.record ? `${g.record.score} (${g.record.player})` : "—"), h("td", null, g.avg_winner === null ? "—" : String(g.avg_winner))),
                ),
              ),
            ),
          ),
          h("h2", null, "Najlepsze wyniki"),
          h(
            "ol",
            { class: "ranking", "data-testid": "top-scores" },
            s.top_scores.map((t) => h("li", null, h("span", null, `${t.player} · ${t.game}`, h("span", { class: "muted small" }, ` · ${t.date}`)), h("b", null, `${t.score} pkt`))),
          ),
        ],
  );
}

function statCard(label: string, value: string, testid?: string): HTMLElement {
  return h("div", { class: "stat-card" }, h("div", { class: "stat-value", ...(testid ? { "data-testid": testid } : {}) }, value), h("div", { class: "muted small" }, label));
}
