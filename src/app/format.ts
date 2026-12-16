// Krótkie opisy wpisów do kafelków i komórek tabeli. Bez DOM.
import { WILDCARD_KEY } from "../engine/index.ts";
import type { Row } from "../engine/index.ts";
import { asList } from "./match.ts";

export function fmtPoints(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

export function summarize(row: Pick<Row, "module" | "params">, value: unknown): string {
  if (value === undefined || value === null) return "—";
  const p = row.params;
  switch (row.module) {
    case "direct_sum": {
      const list = asList(value);
      if (list.length === 0) return "—";
      if (p.input_mode === "live_counter") {
        const last = list.slice(-3).map((n) => `+${n}`).join(" ");
        return list.length > 3 ? `… ${last}` : last;
      }
      const sign = p.sign === -1 ? "−" : "";
      return list.length === 1 ? `${sign}${list[0]}` : `${sign}(${list.join(" + ")})`;
    }
    case "tiered_table": {
      if (p.mode === "multi_instance") {
        const list = asList(value);
        if (!list.length) return "—";
        const counts = new Map<number, number>();
        for (const n of list) counts.set(n, (counts.get(n) ?? 0) + 1);
        return [...counts.entries()]
          .sort((a, b) => b[0] - a[0])
          .map(([n, c]) => (c > 1 ? `${n}×${c}` : String(n)))
          .join(", ");
      }
      return String(value);
    }
    case "set_collection": {
      const obj = (value ?? {}) as Record<string, unknown>;
      const syms: string[] = p.symbols ?? [];
      const base = syms.map((s) => Number(obj[s] ?? 0)).join("/");
      const wild = Number(obj[WILDCARD_KEY] ?? 0);
      return wild > 0 ? `${base} +${wild}J` : base;
    }
    case "boolean_bonus":
      return value === true ? "✓ Tak" : "Nie";
    case "round_tracker": {
      const list = Array.isArray(value) ? value : [];
      if (!list.length) return "—";
      return list
        .map((e) => {
          if (e && typeof e === "object" && !Array.isArray(e)) {
            const o = e as Record<string, unknown>;
            const main = summarize({ module: p.sub_module ?? "direct_sum", params: p.sub_params ?? {} }, o.main);
            return o.penalty ? `${main}/−${o.penalty}` : main;
          }
          return summarize({ module: p.sub_module ?? "direct_sum", params: p.sub_params ?? {} }, e);
        })
        .join(" · ");
    }
    default:
      return String(value);
  }
}

/** Opis liczności graczy, np. "2–4 graczy", "1 gracz". */
export function playersLabel(min: number, max: number): string {
  if (min === max) return min === 1 ? "1 gracz" : `${min} graczy`;
  return `${min}–${max} graczy`;
}
