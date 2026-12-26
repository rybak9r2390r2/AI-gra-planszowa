// Logika Przewodnika bez DOM: który gracz, który krok, pamięć gry, cofanie i zakończenie.
import type { GuideCtx, GuideOption, GuideSpec, GuideStep } from "../games/guideTypes.ts";

export interface GuidePos {
  /** Numer tury od 0; wyznacza gracza. */
  turn: number;
  step: string;
  vars: Record<string, number>;
}

/** Zapis w IndexedDB: partia trwa dalej po zamknięciu aplikacji. */
export interface GuideState {
  version: 2;
  players: string[];
  choice: number;
  pos: GuidePos;
  /** Poprzednie kroki dla „Cofnij”. */
  trail: GuidePos[];
  /** null = gramy; open = pytanie o koniec; win/lose = wynik. */
  end: "open" | "win" | "lose" | null;
  /** Wynik gry kooperacyjnej (np. ocalone złoto). */
  count: number;
  /** Indeksy zwycięzców (gry z punktami). */
  winners: number[];
}

const TRAIL_MAX = 80;
const LAST_ROUND = "last_round";
/** Numer ostatniej tury w grach, w których po sygnale każdy ma jeszcze jedną. */
const LAST_TURN = "last_turn";
const lastTurns = (s: GuideState): Record<string, number> => ({ [LAST_ROUND]: 1, [LAST_TURN]: s.pos.turn + s.players.length });

/** Runda od 0, tura w rundzie (wszystkich graczy razem) i liczba tur na osobę. */
function roundAt(spec: GuideSpec, n: number, turn: number): { round: number; inRound: number; each: number } {
  const t = spec.rounds?.turnsEach;
  if (!Array.isArray(t)) return t ? { round: Math.floor(turn / (n * t)), inRound: turn % (n * t), each: t } : { round: 0, inRound: turn, each: 0 };
  let rest = turn;
  for (const [round, each] of t.entries()) {
    if (rest < each * n) return { round, inRound: rest, each };
    rest -= each * n;
  }
  return { round: t.length, inRound: 0, each: 0 };
}

export function playerAt(spec: GuideSpec, n: number, turn: number): number {
  if (!spec.rounds?.rotate) return turn % n;
  const { round, inRound } = roundAt(spec, n, turn);
  return (round + inRound) % n;
}

export function context(spec: GuideSpec, s: GuideState): GuideCtx {
  const n = s.players.length;
  const { turn, vars } = s.pos;
  const { round, inRound, each } = roundAt(spec, n, turn);
  const lastTurnOf=(player:number)=>{
    for(let i=turn-1;i>=0;i--) if(playerAt(spec,n,i)===player) return i;
    return -1;
  };
  return { n, lastTurnOf, choice: s.choice, turn, own: Math.floor(turn / n), player: playerAt(spec, n, turn), names: s.players, round, left: each - Math.floor(inRound / n), v: (k) => vars[k] ?? 0 };
}

/** Przechodzi przez kroki, które od razu odsyłają dalej. */
function settle(spec: GuideSpec, s: GuideState): GuideState {
  let out = s;
  for (let i = 0; i < 20; i++) {
    const r = spec.steps[out.pos.step](context(spec, out));
    if (typeof r !== "string") return out;
    out = { ...out, pos: { ...out.pos, step: r } };
  }
  throw new Error(`Przewodnik ${spec.id}: pętla przeskoków w kroku ${s.pos.step}`);
}

export function startGuide(spec: GuideSpec, names: string[], choice: number, skipSetup = false): GuideState {
  const players = names.slice(0, spec.players.max).map((n, i) => n.trim() || `Gracz ${i + 1}`);
  while (players.length < spec.players.min) players.push(`Gracz ${players.length + 1}`);
  const step = skipSetup ? (spec.rounds?.start ?? spec.turnStart) : spec.setup[0];
  return settle(spec, { version: 2, players, choice, pos: { turn: 0, step, vars: {} }, trail: [], end: null, count: 0, winners: [] });
}

export const currentPlayer = (spec: GuideSpec, s: GuideState): number => playerAt(spec, s.players.length, s.pos.turn);
export const currentStep = (spec: GuideSpec, s: GuideState): GuideStep => spec.steps[s.pos.step](context(spec, s)) as GuideStep;
export const rulesFor = (spec: GuideSpec, s: GuideState) => spec.rules.filter((r) => !r.when || r.when(context(spec, s)));
export const statusFor = (spec: GuideSpec, s: GuideState) => spec.status?.(context(spec, s)) ?? [];
export const lostReason = (spec: GuideSpec, s: GuideState): string | null => spec.lost?.(context(spec, s)) ?? null;
export const lastRound = (s: GuideState): boolean => !!s.pos.vars[LAST_ROUND];
/** Numer kroku przygotowania i ich liczba w tym wariancie. */
export function setupProgress(spec: GuideSpec, s: GuideState): { at: number; of: number } {
  const ids = spec.setup.filter((id) => typeof spec.steps[id](context(spec, s)) !== "string");
  return { at: ids.indexOf(s.pos.step) + 1, of: ids.length };
}

export function advance(spec: GuideSpec, s: GuideState, o: Pick<GuideOption, "go" | "set">): GuideState {
  const trail = [...s.trail, s.pos].slice(-TRAIL_MAX);
  const vars = { ...s.pos.vars, ...o.set, ...(o.go === "last" ? lastTurns(s) : {}) };
  if (o.go === "end") return { ...s, trail, pos: { ...s.pos, vars: { ...vars, [LAST_ROUND]: 1 } }, end: "open" };
  if (o.go === "win") return { ...s, trail, pos: { ...s.pos, vars }, end: "win", count: 0 };
  if (o.go !== "next" && o.go !== "last") {
    const kept: GuideState = { ...s, trail, pos: { ...s.pos, vars } };
    if (lostReason(spec, kept)) return { ...kept, end: "lose", count: 0 };
    return settle(spec, { ...kept, pos: { ...kept.pos, step: o.go } });
  }
  const turn = s.pos.turn + 1;
  const newRound = !!spec.rounds && roundAt(spec, s.players.length, turn).inRound === 0;
  if ((newRound && lastRound(s)) || (vars[LAST_TURN] && turn > vars[LAST_TURN])) return { ...s, trail, pos: { ...s.pos, vars }, end: "open" };
  return settle(spec, { ...s, trail, pos: { turn, step: (newRound && spec.rounds!.start) || spec.turnStart, vars } });
}

/** Napis na przycisku kończącym turę: kto gra dalej. */
export function nextLabel(spec: GuideSpec, s: GuideState, o: GuideOption): string {
  const next = advance(spec, s, o);
  if (next.end) return "Koniec gry!";
  if (spec.simultaneous) return `Runda ${next.pos.turn + 1}`;
  if (s.players.length === 1) return "Następna tura";
  if (spec.rounds && next.pos.step === spec.rounds.start) return Array.isArray(spec.rounds.turnsEach) ? "Koniec rundy" : "Nowa runda";
  return `Teraz ${next.players[currentPlayer(spec, next)]}`;
}

/** Cofa ostatni krok. Pytanie o koniec otwarte przyciskiem nie jest krokiem, więc tylko się zamyka. */
export function back(spec: GuideSpec, s: GuideState): GuideState {
  if (s.end === "open" && !(spec.end.kind !== "coop" && lastRound(s) && s.trail.length)) return { ...s, end: null };
  if (s.end && s.end !== "open" && spec.end.kind === "race") return { ...s, end: "open" };
  const pos = s.trail.at(-1);
  return pos ? { ...s, pos, trail: s.trail.slice(0, -1), end: null, count: 0, winners: [] } : { ...s, end: null };
}

export const openEnd = (s: GuideState): GuideState => ({ ...s, end: "open" });
/** Wynik wybrany na ekranie końca gry; „Cofnij” wraca do kroku, na którym graliśmy. */
export const setEnd = (s: GuideState, end: "win" | "lose"): GuideState => ({ ...s, trail: [...s.trail, s.pos], end, count: 0 });
/** Ktoś dotarł do mety: dogrywamy rundę. */
export const playLastRound = (s: GuideState, spec?: GuideSpec): GuideState => ({
  ...s,
  end: null,
  trail: [...s.trail, s.pos],
  pos: { ...s.pos, vars: { ...s.pos.vars, ...(spec?.end.kind === "score" ? lastTurns(s) : { [LAST_ROUND]: 1 }) } },
});

export function setCount(spec: GuideSpec, s: GuideState, n: number): GuideState {
  if (spec.end.kind !== "coop") return s;
  const max = s.end === "win" ? spec.end.winCount.max : spec.end.loseCount.max;
  return { ...s, count: Math.max(0, Math.min(max, n)) };
}

/** Kto może wygrać: gracze, a solo także przeciwnik. */
export const contenders = (spec: GuideSpec, s: GuideState): string[] =>
  spec.end.kind === "race" && spec.end.rival && s.players.length === 1 ? [...s.players, spec.end.rival.name] : s.players;

export const toggleWinner = (s: GuideState, i: number): GuideState => ({ ...s, winners: s.winners.includes(i) ? s.winners.filter((x) => x !== i) : [...s.winners, i] });

/** Zapis z innej wersji aplikacji może wskazywać krok, którego już nie ma: wtedy zaczynamy od nowa. */
export function restoreGuide(spec: GuideSpec, raw: unknown): GuideState | null {
  const s = raw as GuideState | null | undefined;
  if (s?.version !== 2 || !Array.isArray(s.players) || !s.players.length || !Array.isArray(s.trail) || !Array.isArray(s.winners)) return null;
  return [s.pos, ...s.trail].every((p) => p?.vars && Object.hasOwn(spec.steps, p.step)) ? s : null;
}

/** Zmiana prowadzenia jest osobnym, odwracalnym krokiem bez zużycia tury. */
export function switchGuidance(spec:GuideSpec,s:GuideState):GuideState {
  if(!spec.team || s.end || s.pos.step!==spec.turnStart) throw Error("Najpierw dokończ bieżący krok");
  const vars={...s.pos.vars,basic:s.pos.vars.basic?0:1};
  return {...s,trail:[...s.trail,s.pos].slice(-TRAIL_MAX),pos:{...s.pos,vars}};
}
