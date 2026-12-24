// Ekran „Test NFC” (#/nfc): czy ten telefon czyta naklejki przez przeglądarkę, czy każda ma
// własny numer i czy nadal działa na koszulce, przez etui i po tasowaniu.
import type { App } from "./main.ts";
import { h } from "./dom.ts";
import { nfcReport, nfcSupported, totalReads, unsupportedHint } from "./nfc.ts";
import type { NfcLog } from "./nfc.ts";
import { statCard } from "./shareViews.ts";
import { header } from "./views.ts";

export function nfcView(app: App): HTMLElement {
  const { phase, log, problem } = app.ui.nfc;
  const supported = nfcSupported();
  const tested = log.tags.length + log.failed + log.unnumbered > 0;
  return h(
    "main",
    { class: "page" },
    header(app, "Test NFC", "#/"),
    resultPanel(app, supported),
    tested ? results(log) : null,
    supported && !tested && phase === "off" && !problem
      ? h("p", { class: "hint small" }, h("b", null, "Nie masz jeszcze naklejek? "), "Samo włączenie czytnika powie, czy telefon się nadaje. Potem przyłóż np. kartę miejską: numer albo „Nie odczytałem” znaczy, że czytnik ją wyczuł.")
      : null,
    supported ? checklist() : null,
    h("div", { class: "sticky-actions" }, supported ? actions(app, tested) : copyAddress(app)),
  );
}

// ---------- duży wynik na górze ----------

interface Panel {
  tone?: "good" | "bad";
  label?: string;
  title: string;
  serial?: string;
  text?: string;
  code?: string;
}

function resultPanel(app: App, supported: boolean): HTMLElement {
  const p = panelFor(app, supported);
  return h(
    "section",
    { class: `nfc-now ${p.tone ?? ""}`, role: "status", "data-testid": "nfc-now" },
    p.label ? h("div", { class: "muted" }, p.label) : null,
    h("div", { class: "nfc-title" }, p.title),
    p.serial ? h("div", { class: "nfc-serial" }, p.serial) : null,
    p.text ? h("p", null, p.text) : null,
    p.code ? h("div", { class: "muted tiny" }, `Kod błędu: ${p.code}`) : null,
  );
}

function panelFor(app: App, supported: boolean): Panel {
  const { phase, log, problem } = app.ui.nfc;
  if (!supported) return { tone: "bad", title: "Tutaj NFC nie zadziała", text: unsupportedHint(navigator.userAgent) };
  if (problem) return { tone: "bad", title: problem.title, text: problem.hint, code: problem.code };
  if (phase === "off") return { title: "Czy ten telefon czyta naklejki?", text: "Kliknij „Zacznij” i zezwól na NFC. Potem przyłóż naklejkę do plecków telefonu, a zobaczysz jej numer." };
  if (phase === "starting") return { title: "Zezwól na NFC", text: "Odpowiedz na pytanie przeglądarki. Jeśli telefon o to poprosi, włącz NFC." };
  const last = log.last;
  if (!last) return { tone: "good", title: "Czytnik działa", text: "Przyłóż naklejkę do plecków telefonu, zwykle w górnej połowie. Przesuwaj ją powoli, aż pokaże się numer." };
  if (last.kind === "failed") return { tone: "bad", title: "Nie odczytałem", text: "Telefon coś wyczuł. Przyłóż jedną naklejkę i przytrzymaj ją chwilę dłużej. Karta płatnicza zwykle tak reaguje, bo to inny rodzaj NFC." };
  if (last.kind === "unnumbered") return { tone: "bad", title: "Brak numeru", text: "Telefon widzi naklejkę, ale nie podał jej numeru. Takiej naklejki nie da się odróżnić od innych." };
  const tag = log.tags[last.index];
  return { tone: "good", label: last.kind === "new" ? "Nowa naklejka" : `Już ją znam, odczyt ${tag.reads}.`, title: `Naklejka ${last.index + 1}`, serial: tag.serial };
}

// ---------- liczniki i lista ----------

function results(log: NfcLog): HTMLElement[] {
  const current = log.last && "index" in log.last ? log.last.index : -1;
  const list = h(
    "ol",
    { class: "nfc-tags", "data-testid": "nfc-tags" },
    log.tags.map((t, i) => h("li", { class: i === current ? "on" : "" }, h("b", null, i + 1), h("span", { class: "nfc-serial" }, t.serial), h("span", { class: "muted" }, `×${t.reads}`))),
  );
  return [
    h("div", { class: "stat-cards" }, statCard("Naklejki", String(log.tags.length), "nfc-count"), statCard("Odczyty", String(totalReads(log))), statCard("Nieudane", String(log.failed + log.unnumbered), "nfc-failed")),
    ...(log.tags.length ? [list] : []),
  ];
}

function checklist(): HTMLElement {
  return h(
    "section",
    null,
    h("h2", null, "Co sprawdzić"),
    h(
      "ol",
      { class: "card nfc-steps" },
      h("li", null, "Goła naklejka: znajdź na pleckach telefonu miejsce, które reaguje od razu."),
      h("li", null, "Naklejka na koszulce, z kartą w środku: przyłóż ją dwa razy, numer ma być ten sam."),
      h("li", null, "To samo z telefonem w etui."),
      h("li", null, "Po kilku mocnych tasowaniach kliknij „Licz od nowa” i przyłóż wszystkie. Licznik ma pokazać tyle, ile masz naklejek."),
    ),
    h("p", { class: "muted small" }, "Do testu wystarczy 10 zwykłych naklejek NTAG213, okrągłych, 25 mm."),
  );
}

// ---------- przyciski ----------

function actions(app: App, tested: boolean): (HTMLElement | null)[] {
  const { phase, log, problem } = app.ui.nfc;
  const copy = (tone: string) =>
    h("button", { type: "button", class: `btn ${tone}`, "data-testid": "nfc-copy", onclick: () => app.copyText(nfcReport(log, navigator.userAgent), "Wynik skopiowany.") }, "📋 Kopiuj wynik");
  if (phase === "starting") return [h("button", { type: "button", class: "btn wide", "data-testid": "nfc-cancel", onclick: () => app.cancelNfc() }, "Anuluj")];
  if (phase === "off") return [tested ? copy("") : null, h("button", { type: "button", class: "btn accent wide", "data-testid": "nfc-start", onclick: () => app.startNfc() }, problem ? "Spróbuj ponownie" : "Zacznij")];
  if (!tested) return [h("div", { class: "spinner" }, "Czekam na naklejkę…")];
  return [h("button", { type: "button", class: "btn", "data-testid": "nfc-reset", onclick: () => app.resetNfc() }, "Licz od nowa"), copy("accent wide")];
}

function copyAddress(app: App): HTMLElement {
  return h("button", { type: "button", class: "btn accent wide", "data-testid": "nfc-copy-address", onclick: () => app.copyText(location.href, "Adres skopiowany.") }, "📋 Kopiuj adres strony");
}
