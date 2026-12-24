// Logika Przewodnika bez DOM: który gracz, który krok, cofanie i zakończenie gry.
import type { GuideSpec, GuideStep } from "../games/guides.ts";

export interface GuidePos {
  /** Numer tury od 0; wyznacza gracza. */
  turn: number;
  step: string;
}

/** Zapis w IndexedDB: partia trwa dalej po zamknięciu aplikacji. */
export interface GuideState {
  version: 1;
  players: string[];
  difficulty: number;
  pos: GuidePos;
  /** Poprzednie kroki dla „Cofnij”. */
  trail: GuidePos[];
  /** null = gramy; open = pytanie o koniec; win/lose = wynik. */
  end: "open" | "win" | "lose" | null;
  /** Ocalone złoto albo pokonane gobliny. */
  count: number;
}

const TRAIL_MAX = 60;

export function startGuide(spec: GuideSpec, names: string[], difficulty: number): GuideState {
  const players = names.slice(0, spec.players.max).map((n, i) => n.trim() || `Gracz ${i + 1}`);
  while (players.length < spec.players.min) players.push(`Gracz ${players.length + 1}`);
  return { version: 1, players, difficulty, pos: { turn: 0, step: spec.setupStart }, trail: [], end: null, count: 0 };
}

export const currentPlayer = (s: GuideState): string => s.players[s.pos.turn % s.players.length];
export const nextPlayer = (s: GuideState): string => s.players[(s.pos.turn + 1) % s.players.length];

export function currentStep(spec: GuideSpec, s: GuideState): GuideStep {
  const step = spec.steps[s.pos.step];
  const merged = s.players.length === 1 && step.solo ? { ...step, ...step.solo } : step;
  const fill = (t: string) => t.replaceAll("{gruz}", String(s.difficulty)).replaceAll("{gracze}", String(s.players.length));
  return { ...merged, title: fill(merged.title), lines: merged.lines?.map(fill), note: merged.note && fill(merged.note) };
}

export function advance(spec: GuideSpec, s: GuideState, go: string): GuideState {
  const pos = go === "next" ? { turn: s.pos.turn + 1, step: spec.turnStart } : { turn: s.pos.turn, step: go };
  if (!spec.steps[pos.step]) return s;
  return { ...s, pos, trail: [...s.trail, s.pos].slice(-TRAIL_MAX) };
}

/** Cofa ostatni krok; z ekranu końca gry wraca do gry. */
export function back(s: GuideState): GuideState {
  if (s.end) return { ...s, end: s.end === "open" ? null : "open", count: 0 };
  const pos = s.trail.at(-1);
  return pos ? { ...s, pos, trail: s.trail.slice(0, -1) } : s;
}

export const setEnd = (s: GuideState, end: "open" | "win" | "lose"): GuideState => ({ ...s, end, count: 0 });

export function setCount(spec: GuideSpec, s: GuideState, n: number): GuideState {
  const max = s.end === "win" ? spec.end.winCount.max : spec.end.loseCount.max;
  return { ...s, count: Math.max(0, Math.min(max, n)) };
}

/** Zapis z innej wersji aplikacji może wskazywać krok, którego już nie ma: wtedy zaczynamy od nowa. */
export function restoreGuide(spec: GuideSpec, raw: unknown): GuideState | null {
  const s = raw as GuideState | null | undefined;
  if (s?.version !== 1 || !Array.isArray(s.players) || !s.players.length || !Array.isArray(s.trail)) return null;
  return [s.pos, ...s.trail].every((p) => p && Object.hasOwn(spec.steps, p.step)) ? s : null;
}
