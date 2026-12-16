// Okna dialogowe na <dialog> zamiast window.confirm(): wygląd aplikacji, duże przyciski,
// więcej niż dwie odpowiedzi (np. wybór gracza). Okno żyje poza #app, więc przerysowanie
// widoku go nie zamyka. Esc i kliknięcie tła = anulowanie (wynik null / false).
import { h } from "./dom.ts";

export interface DialogOption<T> {
  label: string;
  value: T;
  tone?: "accent" | "danger";
}

export interface ChooseOptions<T> {
  title: string;
  message?: string;
  options: DialogOption<T>[];
  /** Tekst przycisku anulowania; null = bez przycisku (nadal działa Esc). */
  cancelLabel?: string | null;
}

let closeOpen: (() => void) | null = null;

/** Pokazuje okno z listą odpowiedzi. Zwraca wybraną wartość albo null po anulowaniu. */
export function choose<T>(o: ChooseOptions<T>): Promise<T | null> {
  closeOpen?.();
  return new Promise((resolve) => {
    const previous = document.activeElement as HTMLElement | null;
    let settled = false;
    const finish = (value: T | null) => {
      if (settled) return;
      settled = true;
      closeOpen = null;
      if (typeof dlg.close === "function" && dlg.open) dlg.close();
      dlg.remove();
      previous?.focus?.({ preventScroll: true });
      resolve(value);
    };
    const cancelLabel = o.cancelLabel === undefined ? "Anuluj" : o.cancelLabel;
    const dlg = h(
      "dialog",
      { class: "dlg", "aria-labelledby": "dlg-title", "data-testid": "dialog" },
      h("h2", { id: "dlg-title" }, o.title),
      o.message ? h("p", { class: "dlg-message" }, o.message) : null,
      h(
        "div",
        { class: "dlg-actions" },
        o.options.map((opt, i) =>
          h(
            "button",
            {
              type: "button",
              class: `btn wide ${opt.tone ?? ""}`,
              "data-testid": i === 0 ? "dialog-ok" : "dialog-option",
              onclick: () => finish(opt.value),
            },
            opt.label,
          ),
        ),
        cancelLabel ? h("button", { type: "button", class: "btn ghost wide", "data-testid": "dialog-cancel", onclick: () => finish(null) }, cancelLabel) : null,
      ),
    );
    // Esc (zdarzenie cancel) i kliknięcie w tło poza ramką okna.
    dlg.addEventListener("cancel", (e) => {
      e.preventDefault();
      finish(null);
    });
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) finish(null);
    });
    closeOpen = () => finish(null);
    document.body.appendChild(dlg);
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
  });
}

export interface AskOptions {
  title?: string;
  okLabel?: string;
  cancelLabel?: string;
  /** Operacja nieodwracalna: przycisk potwierdzenia na czerwono. */
  danger?: boolean;
}

/** Zastępuje confirm(): true tylko po kliknięciu przycisku potwierdzenia. */
export async function ask(message: string, o: AskOptions = {}): Promise<boolean> {
  const r = await choose({
    title: o.title ?? "Potwierdź",
    message,
    options: [{ label: o.okLabel ?? "Tak", value: true, tone: o.danger ? "danger" : "accent" }],
    cancelLabel: o.cancelLabel ?? "Anuluj",
  });
  return r === true;
}
