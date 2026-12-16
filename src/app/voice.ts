// Lokalny parser fraz dyktowanych przy stole, np. „Ania 14”, „ptaki 38”, „Bob jaja dwanaście”,
// „minus trzy”, „najdłuższa trasa tak”. Bez DOM i bez sieci, testowany w Node.
import type { Row } from "../engine/index.ts";
import { asList } from "./match.ts";

export interface VoiceContext {
  players: { id: string; name: string }[];
  rows: { id: string; label: string }[];
  /** Kategoria widoczna na ekranie (krok po kroku) lub otwarta w panelu. */
  currentRowId?: string;
  /** Gracz otwarty w panelu wprowadzania. */
  currentPlayerId?: string;
}

export interface VoiceCommand {
  playerId: string;
  rowId: string;
  value: number | boolean;
}

export type VoiceParse = { ok: true; cmd: VoiceCommand } | { ok: false; reason: string };

export function normalize(s: string): string {
  const map: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
  return s
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => map[c])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- liczby słownie ----------

const UNITS: Record<string, number> = {
  zero: 0, jeden: 1, jedna: 1, jedno: 1, dwa: 2, dwie: 2, trzy: 3, cztery: 4, piec: 5, szesc: 6, siedem: 7, osiem: 8, dziewiec: 9,
  dziesiec: 10, jedenascie: 11, dwanascie: 12, trzynascie: 13, czternascie: 14, pietnascie: 15, szesnascie: 16, siedemnascie: 17, osiemnascie: 18, dziewietnascie: 19,
};
const TENS: Record<string, number> = { dwadziescia: 20, trzydziesci: 30, czterdziesci: 40, piecdziesiat: 50, szescdziesiat: 60, siedemdziesiat: 70, osiemdziesiat: 80, dziewiecdziesiat: 90 };
const HUNDREDS: Record<string, number> = { sto: 100, dwiescie: 200, trzysta: 300, czterysta: 400, piecset: 500, szescset: 600, siedemset: 700, osiemset: 800, dziewiecset: 900 };
const MINUS = new Set(["minus", "-"]);
const YES = new Set(["tak", "jest", "zaliczone", "spelnione"]);
const NO = new Set(["nie", "brak"]);
/** Słowa-łączniki, które nie są ani imieniem, ani kategorią. */
const FILLER = new Set(["ma", "punkty", "punktow", "punkt", "pkt", "razem", "daj", "dodaj", "wpisz", "za", "w", "i", "na", "to", "dla"]);

interface Tok {
  word: string;
  num?: number;
}

/** Zamienia słowa-liczby na liczby („trzydzieści osiem” → 38, „sto dwa” → 102, „minus 3” → -3). */
export function tokenize(text: string): Tok[] {
  const words = normalize(text).split(" ").filter(Boolean);
  const out: Tok[] = [];
  let i = 0;
  while (i < words.length) {
    let neg = false;
    let j = i;
    if (MINUS.has(words[j]) && j + 1 < words.length) {
      neg = true;
      j++;
    }
    const w = words[j];
    if (/^-?\d+$/.test(w)) {
      out.push({ word: words.slice(i, j + 1).join(" "), num: (neg ? -1 : 1) * Number(w) });
      i = j + 1;
      continue;
    }
    let value = 0;
    let used = 0;
    let k = j;
    if (k < words.length && HUNDREDS[words[k]] !== undefined) {
      value += HUNDREDS[words[k]];
      k++;
      used++;
    }
    if (k < words.length && TENS[words[k]] !== undefined) {
      value += TENS[words[k]];
      k++;
      used++;
      if (k < words.length && UNITS[words[k]] !== undefined && UNITS[words[k]] < 10 && UNITS[words[k]] > 0) {
        value += UNITS[words[k]];
        k++;
        used++;
      }
    } else if (k < words.length && UNITS[words[k]] !== undefined) {
      value += UNITS[words[k]];
      k++;
      used++;
    }
    if (used > 0) {
      out.push({ word: words.slice(i, k).join(" "), num: neg ? -value : value });
      i = k;
    } else {
      out.push({ word: words[i] });
      i++;
    }
  }
  return out;
}

// ---------- dopasowanie nazw ----------

function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Podobieństwo słów z uwzględnieniem odmiany („Ania” / „Ani” / „Anię”, „ptaki” / „ptakach”). */
export function wordSim(said: string, target: string): number {
  if (said === target) return 1;
  const stem = Math.max(3, Math.min(target.length - 1, 5));
  if (said.length >= 3 && target.length >= 3 && said.slice(0, stem) === target.slice(0, stem)) return 0.85;
  if (said.length >= 3 && target.startsWith(said) && said.length >= target.length - 2) return 0.8;
  // Odmiana ze zmianą końcówki („Bartek” → „Bartka”, „Marek” → „Marka”): wspólny początek bez 2 ostatnich liter.
  let common = 0;
  while (common < said.length && common < target.length && said[common] === target[common]) common++;
  if (common >= 4 && common >= target.length - 2 && Math.abs(said.length - target.length) <= 2) return 0.75;
  if (target.length >= 4 && lev(said, target) <= (target.length >= 7 ? 2 : 1)) return 0.7;
  return 0;
}

interface Match {
  id: string;
  score: number;
  used: Set<number>;
}

function bestMatch(items: { id: string; text: string }[], words: string[], skip: Set<number>): Match | null | "ambiguous" {
  const results: Match[] = [];
  for (const it of items) {
    const parts = normalize(it.text).split(" ").filter((w) => w.length >= 2 && !FILLER.has(w));
    if (!parts.length) continue;
    let matched = 0;
    const used = new Set<number>();
    for (const part of parts) {
      let best = 0;
      let at = -1;
      words.forEach((w, i) => {
        if (skip.has(i) || used.has(i)) return;
        const s = wordSim(w, part);
        if (s > best) {
          best = s;
          at = i;
        }
      });
      if (best >= 0.7) {
        matched += best;
        used.add(at);
      }
    }
    // Ułamek dopasowanych słów etykiety (np. „Najdłuższa trasa”: wystarczy „trasa”, ale dwa słowa wygrywają).
    const score = matched / parts.length + used.size * 0.01;
    if (used.size) results.push({ id: it.id, score, used });
  }
  results.sort((a, b) => b.score - a.score);
  if (!results.length || results[0].score < 0.45) return null;
  if (results[1] && Math.abs(results[0].score - results[1].score) < 0.001) return "ambiguous";
  return results[0];
}

export function parseVoice(text: string, ctx: VoiceContext): VoiceParse {
  const toks = tokenize(text);
  if (!toks.length) return { ok: false, reason: "Nic nie usłyszałem." };
  const nums = toks.map((t, i) => ({ t, i })).filter((x) => x.t.num !== undefined);
  const words = toks.map((t) => t.word);
  const numIdx = new Set(nums.map((n) => n.i));

  const player = bestMatch(ctx.players.map((p) => ({ id: p.id, text: p.name })), words, numIdx);
  if (player === "ambiguous") return { ok: false, reason: "Nie wiem, o którego gracza chodzi (podobne imiona)." };
  const skip = new Set([...numIdx, ...(player ? player.used : [])]);
  const row = bestMatch(ctx.rows.map((r) => ({ id: r.id, text: `${r.label}` })), words, skip);
  if (row === "ambiguous") return { ok: false, reason: "Nie wiem, o którą kategorię chodzi." };

  const playerId = player?.id ?? ctx.currentPlayerId;
  const rowId = row?.id ?? ctx.currentRowId;
  if (!playerId) return { ok: false, reason: "Powiedz imię gracza, np. „Ania 14”." };
  if (!rowId) return { ok: false, reason: "Powiedz kategorię, np. „ptaki 38”." };

  const rest = toks.filter((_, i) => !skip.has(i) && !(row && row.used.has(i))).map((t) => t.word);
  let value: number | boolean | undefined;
  if (nums.length) value = nums[nums.length - 1].t.num!;
  else if (rest.some((w) => YES.has(w))) value = true;
  else if (rest.some((w) => NO.has(w))) value = false;
  if (value === undefined) return { ok: false, reason: "Nie usłyszałem liczby." };
  return { ok: true, cmd: { playerId, rowId, value } };
}

// ---------- zastosowanie do wiersza ----------

export type VoiceApply = { ok: true; value: unknown; preview: string } | { ok: false; reason: string };

/** Jak polecenie zmienia wpis w danym module (lista = dopisanie, liczba = ustawienie). */
export function applyVoice(row: Pick<Row, "module" | "params">, current: unknown, value: number | boolean): VoiceApply {
  const p = row.params;
  const num = typeof value === "number" ? value : null;
  switch (row.module) {
    case "boolean_bonus": {
      const v = typeof value === "boolean" ? value : value !== 0;
      return { ok: true, value: v, preview: v ? "Tak" : "Nie" };
    }
    case "direct_sum": {
      if (num === null) return { ok: false, reason: "Ta kategoria potrzebuje liczby." };
      if (num < 0 && !p.allow_negative) return { ok: false, reason: "Ta kategoria nie przyjmuje liczb ujemnych." };
      if (p.input_mode === "single") return { ok: true, value: num, preview: `= ${num}` };
      const list = asList(current);
      return { ok: true, value: [...list, num], preview: `${list.length ? list.join(" + ") + " + " : ""}${num}` };
    }
    case "tiered_table":
      if (num === null || num < 0) return { ok: false, reason: "Podaj liczbę dodatnią." };
      if (p.mode === "multi_instance") return { ok: true, value: [...asList(current), num], preview: `+ ${num}` };
      return { ok: true, value: num, preview: `= ${num}` };
    case "ratio_multiplier":
    case "penalty_and_caps":
    case "majority_ranking":
      if (num === null || num < 0) return { ok: false, reason: "Podaj liczbę dodatnią." };
      return { ok: true, value: num, preview: `= ${num}` };
    default:
      return { ok: false, reason: "Tę kategorię wpisz ręcznie (rundy i zestawy symboli nie obsługują dyktowania)." };
  }
}
