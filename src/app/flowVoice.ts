// Komendy głosowe Asystenta: lokalny parser bez DOM (testy w Node). Rozpoznany tekst jest
// dopasowywany do przycisków widocznych na bieżącej karcie („cele” głosu), więc głos zawsze
// robi dokładnie to samo, co kliknięcie. Bez polskich znaków i odmian: porównanie początków słów.

export interface VoiceTarget {
  /** Tekst przycisku, np. „Zagraj ptaka” albo „+1 nektar (Las)”. */
  label: string;
  /** Dodatkowe frazy, np. „tak” dla „Tak, koniec gry”. */
  aliases?: string[];
  /** Główny przycisk karty: „dalej”, „gotowe”, „następny” trafiają tutaj. */
  primary?: boolean;
}

export type FlowVoiceResult =
  | { kind: "target"; index: number }
  | { kind: "undo" }
  | { kind: "error"; reason: string };

const STOP = new Set(["na", "do", "dla", "i", "z", "ze", "w", "we", "to", "teraz", "prosze", "sie", "a", "o", "jest", "bedzie"]);
const NAV = ["dalej", "gotowe", "gotowy", "nastepny", "nastepna", "nastepne", "zatwierdz", "ok", "okej", "kontynuuj"];

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => ({ ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" })[c]!)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Słowa niosące znaczenie: bez spójników i liczb (np. „+1”). */
function words(s: string): string[] {
  return normalize(s)
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
}

/** Te same słowa z dokładnością do końcówki: „ptak” = „ptaka”, „jaja” = „jajo”, „podloga” = „podloge”. */
export function similar(a: string, b: string): boolean {
  if (a === b) return true;
  const m = Math.min(a.length, b.length);
  if (m < 3) return false;
  const need = m >= 5 ? 4 : 3;
  let k = 0;
  while (k < m && a[k] === b[k]) k++;
  return k >= need;
}

function score(textWords: string[], alias: string): number {
  const aw = words(alias);
  if (!aw.length) return 0;
  const matched = aw.filter((a) => textWords.some((t) => similar(a, t))).length;
  if (!matched) return 0;
  const extraText = textWords.filter((t) => !aw.some((a) => similar(a, t))).length;
  // Brakujące słowo przycisku i nadmiarowe słowo frazy kosztują tyle samo: „jaja” → „Złóż jaja”
  // (7 pkt) i „Ania zaczyna” → „Ania” (7) przechodzą, a „koniec tury” → „Koniec rundy” (4) nie.
  return matched * 10 - (aw.length - matched) * 3 - extraText * 3;
}

const MIN_SCORE = 6;

/**
 * Wybiera przycisk dla rozpoznanej frazy. Kolejność: „cofnij”, najlepsze dopasowanie do tekstu
 * przycisku, a gdy nic nie pasuje: słowo nawigacji („dalej”, „gotowe”, „następny”, „koniec tury”)
 * uruchamia główny przycisk karty.
 */
export function matchFlowCommand(text: string, targets: VoiceTarget[]): FlowVoiceResult {
  const n = normalize(text);
  const tw = words(text);
  if (!n) return { kind: "error", reason: "Nie usłyszałem komendy." };
  if (n.split(" ").some((w) => w.startsWith("cofn"))) return { kind: "undo" };
  const scored = targets.map((t, index) => ({ index, s: Math.max(...[t.label, ...(t.aliases ?? [])].map((a) => score(tw, a))) }));
  const best = Math.max(0, ...scored.map((x) => x.s));
  if (best >= MIN_SCORE) {
    const top = scored.filter((x) => x.s === best);
    if (top.length === 1) return { kind: "target", index: top[0].index };
    return { kind: "error", reason: `Niejednoznaczne: ${top.map((x) => `„${targets[x.index].label}”`).join(" czy ")}?` };
  }
  const nav = n.split(" ").some((w) => NAV.includes(w)) || /\bkoniec tury\b/.test(n);
  const primary = targets.findIndex((t) => t.primary);
  if (nav && primary >= 0) return { kind: "target", index: primary };
  const hint = targets.slice(0, 4).map((t) => `„${t.label.replace(/[→✓🏁⏹▶🎲]/gu, "").trim()}”`);
  return { kind: "error", reason: hint.length ? `Nie rozpoznałem „${text.trim()}”. Powiedz np. ${hint.join(", ")}.` : `Nie rozpoznałem „${text.trim()}”.` };
}
