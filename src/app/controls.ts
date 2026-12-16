// Kontrolki wprowadzania w panelu Bottom Sheet, po jednej na moduł wiersza (Część 6.2).
import { tierLookup, WILDCARD_KEY } from "../engine/modules.ts";
import type { Row } from "../engine/index.ts";
import { h } from "./dom.ts";
import { asList, asNumber } from "./match.ts";

/** Źródło i cel wartości dla kontrolki (wiersz albo część rundy). */
export interface Editor {
  get(): unknown;
  set(v: unknown): void;
}

/** Wspólny bufor klawiatury, przechowywany przez aplikację między renderami. */
export interface KeypadBuffer {
  get(): string;
  set(v: string): void;
}

type Spec = Pick<Row, "module" | "params">;

export function control(spec: Spec, ed: Editor, buf: KeypadBuffer, label?: string): HTMLElement {
  const p = spec.params;
  switch (spec.module) {
    case "direct_sum":
      if (p.input_mode === "live_counter") return liveCounter(ed, p.buttons ?? [1, 2, 3]);
      if (p.input_mode === "single") return keypadSingle(ed, buf, !!p.allow_negative);
      return keypadList(ed, buf, !!p.allow_negative, p.sign === -1);
    case "tiered_table":
      if (p.mode === "multi_instance") return tapToAdd(ed, p);
      return stepper(ed, label, (n) => `${n} → ${tierLookup(n, p)} pkt`);
    case "ratio_multiplier":
    case "penalty_and_caps":
      return stepper(ed, label);
    case "majority_ranking":
      return stepper(ed, label);
    case "set_collection":
      return setCounters(ed, p.symbols ?? [], !!p.wildcards);
    case "boolean_bonus":
      return toggle(ed);
    default:
      return keypadList(ed, buf, true, false);
  }
}

// ---------- klawiatura ----------

function keys(buf: KeypadBuffer, allowNegative: boolean, onChange: (s: string) => void): HTMLElement {
  const press = (k: string) => {
    let s = buf.get();
    if (k === "⌫") s = s.slice(0, -1);
    else if (k === "C") s = "";
    else if (k === "±") s = s.startsWith("-") ? s.slice(1) : `-${s}`;
    else if (s.replace("-", "").length < 5) s = s === "0" ? k : s === "-0" ? `-${k}` : s + k;
    buf.set(s);
    onChange(s);
  };
  const layout = ["7", "8", "9", "4", "5", "6", "1", "2", "3", allowNegative ? "±" : "C", "0", "⌫"];
  return h(
    "div",
    { class: "keypad" },
    layout.map((k) => h("button", { type: "button", class: "key", "data-key": k, onclick: () => press(k) }, k)),
  );
}

function parseBuf(s: string): number | undefined {
  if (s === "" || s === "-") return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function keypadSingle(ed: Editor, buf: KeypadBuffer, allowNegative: boolean): HTMLElement {
  const display = h("div", { class: "display", "data-testid": "display" }, buf.get() || "0");
  return h(
    "div",
    { class: "ctl" },
    display,
    keys(buf, allowNegative, (s) => {
      display.textContent = s || "0";
      ed.set(parseBuf(s));
    }),
  );
}

/** Klawiatura sumująca: pasek „4 + 7 + 2 = 13”, przycisk + dodaje wpis, dotknięcie wpisu go usuwa. */
function keypadList(ed: Editor, buf: KeypadBuffer, allowNegative: boolean, negative: boolean): HTMLElement {
  const list = asList(ed.get());
  const sum = list.reduce((s, n) => s + n, 0);
  const commit = () => {
    const n = parseBuf(buf.get());
    if (n === undefined) return;
    buf.set("");
    ed.set([...asList(ed.get()), n]);
  };
  const pending = h("span", { class: "pending", "data-testid": "pending" }, buf.get());
  return h(
    "div",
    { class: "ctl" },
    h(
      "div",
      { class: "tape", "data-testid": "tape" },
      list.map((n, i) => [
        i > 0 ? h("span", { class: "op" }, "+") : null,
        h(
          "button",
          {
            type: "button",
            class: "chip",
            title: "Usuń wpis",
            onclick: () => ed.set([...list.slice(0, i), ...list.slice(i + 1)]),
          },
          String(n),
        ),
      ]),
      list.length ? h("span", { class: "op" }, "+") : null,
      pending,
      h("span", { class: "sum" }, `= ${negative ? "−" : ""}${sum}`),
    ),
    keys(buf, allowNegative, (s) => {
      pending.textContent = s;
    }),
    h(
      "div",
      { class: "row-actions" },
      h("button", { type: "button", class: "btn wide", "data-testid": "add-entry", onclick: commit }, "+ Dodaj"),
    ),
  );
}

/** Wypłukuje niezatwierdzony bufor klawiatury sumującej (np. przy „Następny gracz”). */
export function flushBuffer(spec: Spec, ed: Editor, buf: KeypadBuffer): void {
  if (spec.module !== "direct_sum" || spec.params.input_mode === "single" || spec.params.input_mode === "live_counter") return;
  const n = parseBuf(buf.get());
  if (n !== undefined) ed.set([...asList(ed.get()), n]);
  buf.set("");
}

/** Wartość początkowa bufora dla nowo otwartej kontrolki. */
export function initialBuffer(spec: Spec, value: unknown): string {
  if (spec.module === "direct_sum" && spec.params.input_mode === "single" && typeof value === "number") return String(value);
  return "";
}

// ---------- live counter ----------

function liveCounter(ed: Editor, buttons: number[]): HTMLElement {
  const list = asList(ed.get());
  const total = list.reduce((s, n) => s + n, 0);
  return h(
    "div",
    { class: "ctl" },
    h("div", { class: "display big", "data-testid": "display" }, String(total)),
    h(
      "div",
      { class: "live-buttons" },
      buttons.map((b) =>
        h("button", { type: "button", class: "btn live", onclick: () => ed.set([...asList(ed.get()), b]) }, `+${b}`),
      ),
    ),
    h(
      "div",
      { class: "history" },
      h("span", { class: "muted" }, "Ostatnie: "),
      list.slice(-8).map((n) => h("span", { class: "chip small" }, `+${n}`)),
      h(
        "button",
        { type: "button", class: "btn", disabled: list.length === 0, onclick: () => ed.set(list.slice(0, -1)) },
        "↶ Cofnij",
      ),
    ),
  );
}

// ---------- stepper ----------

function stepper(ed: Editor, label?: string, preview?: (n: number) => string): HTMLElement {
  const v = asNumber(ed.get());
  const set = (n: number) => ed.set(Math.max(0, n));
  const input = h("input", {
    class: "step-value",
    type: "number",
    inputmode: "numeric",
    min: "0",
    value: String(v),
    "aria-label": label ?? "Wartość",
    onchange: (e: Event) => {
      const n = Number((e.target as HTMLInputElement).value);
      set(Number.isFinite(n) ? Math.floor(n) : 0);
    },
  });
  return h(
    "div",
    { class: "ctl" },
    label ? h("div", { class: "muted" }, label) : null,
    h(
      "div",
      { class: "stepper" },
      [-5, -1].map((d) => h("button", { type: "button", class: "btn", onclick: () => set(v + d) }, String(d))),
      input,
      [1, 5].map((d) => h("button", { type: "button", class: "btn", onclick: () => set(v + d) }, `+${d}`)),
    ),
    preview ? h("div", { class: "muted center" }, preview(v)) : null,
  );
}

// ---------- tap-to-add ----------

function tapToAdd(ed: Editor, p: Record<string, any>): HTMLElement {
  const list = asList(ed.get());
  const table: Record<string, number> = p.table ?? {};
  const keysSorted = Object.keys(table).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  const counts = new Map<number, number>();
  for (const n of list) counts.set(n, (counts.get(n) ?? 0) + 1);
  const removeOne = (n: number) => {
    const i = list.lastIndexOf(n);
    if (i >= 0) ed.set([...list.slice(0, i), ...list.slice(i + 1)]);
  };
  return h(
    "div",
    { class: "ctl" },
    h(
      "div",
      { class: "tiles" },
      keysSorted.map((k) =>
        h(
          "button",
          { type: "button", class: "tile", "data-len": String(k), onclick: () => ed.set([...asList(ed.get()), k]) },
          h("b", null, String(k)),
          h("small", null, `→ ${table[String(k)]}`),
          counts.get(k) ? h("span", { class: "badge" }, `×${counts.get(k)}`) : null,
        ),
      ),
    ),
    h(
      "div",
      { class: "history" },
      list.length === 0 ? h("span", { class: "muted" }, "Dotknij długość każdej trasy.") : null,
      [...counts.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([n, c]) =>
          h("button", { type: "button", class: "chip", title: "Usuń jedną", onclick: () => removeOne(n) }, `${n}${c > 1 ? ` ×${c}` : ""} ✕`),
        ),
      h(
        "button",
        { type: "button", class: "btn", disabled: list.length === 0, onclick: () => ed.set(list.slice(0, -1)) },
        "↶ Cofnij",
      ),
    ),
  );
}

// ---------- set collection ----------

function setCounters(ed: Editor, symbols: string[], wildcards: boolean): HTMLElement {
  const obj = { ...((ed.get() ?? {}) as Record<string, number>) };
  const keysList = wildcards ? [...symbols, WILDCARD_KEY] : symbols;
  const set = (k: string, n: number) => ed.set({ ...obj, [k]: Math.max(0, n) });
  return h(
    "div",
    { class: "ctl sets" },
    keysList.map((k) => {
      const v = asNumber(obj[k]);
      return h(
        "div",
        { class: "set-counter" },
        h("div", { class: "muted" }, k === WILDCARD_KEY ? "Joker" : k),
        h("button", { type: "button", class: "btn", onclick: () => set(k, v - 1) }, "−"),
        h("span", { class: "set-value", "data-symbol": k }, String(v)),
        h("button", { type: "button", class: "btn", onclick: () => set(k, v + 1) }, "+"),
      );
    }),
  );
}

// ---------- toggle ----------

function toggle(ed: Editor): HTMLElement {
  const on = ed.get() === true;
  return h(
    "div",
    { class: "ctl" },
    h(
      "button",
      { type: "button", class: `toggle ${on ? "on" : ""}`, "aria-pressed": String(on), onclick: () => ed.set(!on) },
      on ? "✓ Tak" : "Nie",
    ),
  );
}
