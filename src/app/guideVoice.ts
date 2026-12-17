// Komendy głosowe Przewodnika: lokalny parser bez DOM (testy w Node). Rozpoznany tekst
// (Web Speech API) zamieniamy na jedno polecenie ekranu; nic nie jest wysyłane na własny serwer.
// Porównanie bez polskich znaków i końcówek („ptak” = „ptaka”, „jajo” = „jaja”).
import type { GuideActionCard } from "../engine/index.ts";
import { normalize, similar } from "./flowVoice.ts";

export type GuideVoiceCommand =
  | { kind: "next" }
  | { kind: "repeat" }
  | { kind: "undo" }
  | { kind: "read" }
  | { kind: "details" }
  | { kind: "sheet" }
  | { kind: "action"; actionId: string }
  | { kind: "error"; reason: string };

export interface GuideVoiceContext {
  /** Kafelki akcji widoczne na karcie TERAZ (krok tury). */
  actions: GuideActionCard[];
  /** Karta z pętlą rund (np. Azul): „nie / następna runda” i „tak / koniec gry”. */
  loop: boolean;
}

const STOP = new Set(["na", "do", "dla", "i", "z", "ze", "w", "we", "to", "teraz", "prosze", "sie", "a", "o", "jest", "mi", "nam"]);
const NEXT = ["zaliczone", "zaliczony", "zalicz", "dalej", "gotowe", "gotowy", "gotowa", "nastepny", "nastepna", "nastepne", "nastepnie", "ok", "okej"];

const words = (s: string): string[] => normalize(s).split(" ").filter((w) => w && !STOP.has(w));
const has = (tw: string[], ...stems: string[]): boolean => tw.some((w) => stems.some((s) => w.startsWith(s)));

/** Najlepiej pasujący kafelek akcji (tytuł albo synonim) albo null; remis = niejednoznaczne. */
function matchAction(tw: string[], actions: GuideActionCard[]): GuideVoiceCommand | null {
  const meaningful = tw.filter((w) => w.length >= 3);
  if (!meaningful.length) return null;
  const scored = actions.map((a) => {
    const phrases = [a.title, ...(a.voice_aliases ?? [])].map((p) => normalize(p).split(" ").filter((w) => w.length >= 3 && !STOP.has(w)));
    const s = Math.max(0, ...phrases.map((pw) => pw.filter((p) => meaningful.some((t) => similar(p, t))).length));
    return { a, s };
  });
  const best = Math.max(0, ...scored.map((x) => x.s));
  if (!best) return null;
  const top = scored.filter((x) => x.s === best);
  if (top.length > 1) return { kind: "error", reason: `Niejednoznaczne: ${top.map((x) => `„${x.a.title}”`).join(" czy ")}?` };
  return { kind: "action", actionId: top[0].a.id };
}

/**
 * Kolejność: cofnij → czytaj → szczegóły → pętla rund (tak / nie) → arkusz → kafelek akcji →
 * „zaliczone / dalej / gotowe / następny”.
 */
export function parseGuideCommand(text: string, ctx: GuideVoiceContext): GuideVoiceCommand {
  const n = normalize(text);
  if (!n) return { kind: "error", reason: "Nie usłyszałem komendy." };
  const tw = words(text);
  if (has(tw, "cofn", "wstecz")) return { kind: "undo" };
  if (has(tw, "czyt", "przeczyt")) return { kind: "read" };
  if (has(tw, "szczegol", "dodatk")) return { kind: "details" };
  if (ctx.loop) {
    if (tw.includes("nie") || /\b(nastepna|kolejna) runda\b/.test(n)) return { kind: "repeat" };
    if (tw.includes("tak") || /\bkoniec gry\b/.test(n)) return { kind: "next" };
  }
  if (has(tw, "arkusz", "punkt")) return { kind: "sheet" };
  const action = matchAction(tw, ctx.actions);
  if (action) return action;
  if (tw.some((w) => NEXT.includes(w))) {
    if (ctx.loop) return { kind: "error", reason: "Powiedz „nie — następna runda” albo „tak — koniec gry”." };
    return { kind: "next" };
  }
  const examples = ["„zaliczone”", "„cofnij”", "„czytaj”", "„szczegóły”", "„arkusz”", ...ctx.actions.slice(0, 2).map((a) => `„${a.title}”`)];
  return { kind: "error", reason: `Nie rozpoznałem „${text.trim()}”. Powiedz np. ${examples.join(", ")}.` };
}
