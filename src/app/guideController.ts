// Model ekranu Przewodnika Krok po Kroku: co pokazać (Ukończone, TERAZ, DALEJ, Historia, Zasady),
// jakie przyciski są pod kartą i jak zmienia się stan po kliknięciu. Bez DOM i bez IndexedDB
// (testy w Node). Widok: guideView.ts, zapis i nawigacja: App.guideCommand() w main.ts.
import type { GameGuideSpec, GuideActionCard, GuideState, GuideStep } from "../engine/index.ts";
import { completeCurrentStep, currentStep, initGuide, jumpToStep, repeatRound, resolveStep, rewindTo, stepIndex, undoLastStep } from "../engine/index.ts";
import * as FC from "./flowController.ts";
import * as M from "./match.ts";

export type GuideTab = "guide" | "history" | "rules";

export const DEFAULT_DONE = "ZALICZONE — DALEJ";
export const DEFAULT_REPEAT = "NASTĘPNA RUNDA";
export const DEFAULT_LOOP_END = "🏁 KONIEC GRY — ARKUSZ PUNKTÓW";
export const DEFAULT_LAST = "🏁 PRZEJDŹ DO ARKUSZA PUNKTÓW";

/** Polecenia ekranu (kliknięcie albo komenda głosowa). */
export type GuideCommand =
  | { type: "complete" }
  | { type: "repeat" }
  | { type: "undo" }
  | { type: "jump"; stepId: string }
  | { type: "rewind"; logIndex: number }
  | { type: "reset" };

export interface GuideCommandResult {
  state: GuideState;
  /** Zmienił się bieżący krok albo dziennik (zapis + przewinięcie na górę). */
  changed: boolean;
  /** Ostatni krok zaliczony: otwórz Arkusz Punktów. */
  toSheet: boolean;
}

export function applyGuideCommand(spec: GameGuideSpec, state: GuideState, cmd: GuideCommand): GuideCommandResult {
  let next: GuideState;
  let toSheet = false;
  switch (cmd.type) {
    case "complete": {
      const r = completeCurrentStep(spec, state);
      next = r.state;
      toSheet = r.finished;
      break;
    }
    case "repeat":
      next = repeatRound(spec, state);
      break;
    case "undo":
      next = undoLastStep(spec, state);
      break;
    case "jump":
      next = jumpToStep(spec, state, cmd.stepId);
      break;
    case "rewind":
      next = rewindTo(spec, state, cmd.logIndex);
      break;
    case "reset":
      next = initGuide(spec);
      break;
  }
  return { state: next, changed: next !== state, toSheet };
}

/** Przycisk pod kartą TERAZ (zawsze aktywny: przewodnik niczego nie blokuje). */
export interface GuideButton {
  label: string;
  command: GuideCommand;
  /** finish = przejście do Arkusza Punktów. */
  intent: "next" | "repeat" | "finish";
  testid: string;
}

/** Napis bez ikony na początku dostaje „✔ ” (np. „ZALICZONE — DALEJ” → „✔ ZALICZONE — DALEJ”). */
function withCheck(label: string): string {
  return /^[\p{L}\p{N}]/u.test(label) ? `✔ ${label}` : label;
}

export function hasLoop(spec: GameGuideSpec, step: GuideStep): boolean {
  return !!step.repeatLoopTargetId && stepIndex(spec, step.repeatLoopTargetId) >= 0;
}

/**
 * Przyciski pod kartą: zwykle jeden zielony „✔ ZALICZONE — DALEJ”; w turze „KONIEC RUNDY X”;
 * w kroku z pętlą rund dwa (następna runda / koniec gry); w ostatnim kroku „Przejdź do arkusza”.
 */
export function doneButtons(spec: GameGuideSpec, state: GuideState): GuideButton[] {
  const raw = currentStep(spec, state);
  const step = resolveStep(raw, state.roundCounter);
  const last = stepIndex(spec, raw.id) === spec.steps.length - 1;
  if (hasLoop(spec, raw)) {
    return [
      { label: withCheck(step.repeatLabel ?? DEFAULT_REPEAT), command: { type: "repeat" }, intent: "repeat", testid: "guide-repeat" },
      { label: withCheck(step.doneLabel ?? DEFAULT_LOOP_END), command: { type: "complete" }, intent: last ? "finish" : "next", testid: "guide-done" },
    ];
  }
  if (last) return [{ label: withCheck(step.doneLabel ?? DEFAULT_LAST), command: { type: "complete" }, intent: "finish", testid: "guide-done" }];
  const label = step.doneLabel ?? (raw.kind === "turn" ? `ZALICZONE — KONIEC RUNDY ${state.roundCounter}` : DEFAULT_DONE);
  return [{ label: withCheck(label), command: { type: "complete" }, intent: "next", testid: "guide-done" }];
}

/** Odznaka karty TERAZ, np. „★ TERAZ · KROK 3 z 13 · PRZYGOTOWANIE”. */
export function badge(spec: GameGuideSpec, state: GuideState): string {
  const raw = currentStep(spec, state);
  const step = resolveStep(raw, state.roundCounter);
  return `★ TERAZ · KROK ${stepIndex(spec, raw.id) + 1} z ${spec.steps.length} · ${step.phaseLabel}`;
}

export interface LogEntry {
  /** Pozycja w dzienniku (do Cofnij / cofnięcia do punktu). */
  logIndex: number;
  stepId: string;
  /** Numer kroku w przewodniku (od 1). */
  number: number;
  title: string;
  phaseLabel: string;
  round: number;
}

export function logEntries(spec: GameGuideSpec, state: GuideState): LogEntry[] {
  return state.completedStepIds.map((id, i) => {
    const raw = spec.steps[Math.max(0, stepIndex(spec, id))];
    const round = state.completedRounds?.[i] ?? state.roundCounter;
    const s = resolveStep(raw, round);
    return { logIndex: i, stepId: id, number: stepIndex(spec, id) + 1, title: s.title, phaseLabel: s.phaseLabel, round };
  });
}

export interface CompletedView {
  last: LogEntry | null;
  /** Starsze kroki zwinięte do jednego paska („Ukończono 3 kroki ⌄”). */
  older: LogEntry[];
}

export function completedView(spec: GameGuideSpec, state: GuideState): CompletedView {
  const all = logEntries(spec, state);
  return { last: all[all.length - 1] ?? null, older: all.slice(0, -1).reverse() };
}

/** „1 krok”, „2–4 kroki”, „5+ kroków” (z wyjątkiem 12–14). */
export function stepsWord(n: number): string {
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return `${n} ${n === 1 ? "krok" : few ? "kroki" : "kroków"}`;
}

export interface UpcomingEntry {
  stepId: string;
  number: number;
  title: string;
  phaseLabel: string;
  description: string;
}

/** Sekcja DALEJ (N): kroki po bieżącym w kolejności przewodnika. */
export function upcoming(spec: GameGuideSpec, state: GuideState): UpcomingEntry[] {
  const idx = Math.max(0, stepIndex(spec, state.currentStepId));
  return spec.steps.slice(idx + 1).map((raw, k) => {
    const s = resolveStep(raw, state.roundCounter);
    return { stepId: raw.id, number: idx + k + 2, title: s.title, phaseLabel: s.phaseLabel, description: s.description };
  });
}

export interface RulesEntry {
  stepId: string;
  number: number;
  title: string;
  phaseLabel: string;
  kind: GuideStep["kind"];
  current: boolean;
  /** Zaliczony w tej partii (co najmniej raz). */
  done: boolean;
}

/** Zakładka Zasady: mapa wszystkich etapów (szybki skok do dowolnego kroku). */
export function rulesMap(spec: GameGuideSpec, state: GuideState): RulesEntry[] {
  const done = new Set(state.completedStepIds);
  return spec.steps.map((raw, i) => {
    const s = resolveStep(raw, state.roundCounter);
    return { stepId: raw.id, number: i + 1, title: s.title, phaseLabel: s.phaseLabel, kind: raw.kind, current: raw.id === state.currentStepId, done: done.has(raw.id) };
  });
}

/** Skrócona ściągawka tury: kafelki akcji z kroków tury, każdy raz (po id). */
export function turnCheatSheet(spec: GameGuideSpec): GuideActionCard[] {
  const seen = new Set<string>();
  const out: GuideActionCard[] = [];
  for (const s of spec.steps) for (const a of s.actions ?? []) if (!seen.has(a.id)) {
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

/** Tekst lektora: tytuł, opis i przykład bieżącej karty TERAZ. */
export function stepSpeech(step: GuideStep): string {
  const parts = [step.title.replace(/[.:!?]?$/, ".")];
  if (step.description) parts.push(step.description.replace(/\s*\n+\s*/g, " "));
  if (step.example) parts.push(`Przykład: ${step.example}`);
  return parts.join(" ");
}

/** Tekst lektora dla kafelka akcji (komenda głosowa z nazwą akcji). */
export function actionSpeech(a: GuideActionCard): string {
  return [a.title.replace(/[.:!?]?$/, "."), ...a.steps, ...(a.reminder ? [a.reminder] : [])].join(" ");
}

// ---------- 🤖 Zapytaj AI o zasadę ----------

export interface AiQuestionContext {
  gameTitle: string;
  patchTitles: string[];
  step: GuideStep;
  question: string;
  hasPhoto: boolean;
}

/** Pytanie z kontekstem: do Gemini (BYOK) albo do skopiowania do dowolnego czatu AI. */
export function aiQuestionPrompt(c: AiQuestionContext): string {
  const context = [
    `Gram w grę planszową „${c.gameTitle}”${c.patchTitles.length ? ` (dodatki i warianty: ${c.patchTitles.join(", ")})` : ""}.`,
    `Jesteśmy na etapie: ${c.step.phaseLabel} — ${c.step.title}.`,
    c.step.description ? `Opis etapu: ${c.step.description.replace(/\s*\n+\s*/g, " ")}` : "",
    c.hasPhoto ? "W załączniku jest zdjęcie karty, o którą pytam." : "",
  ].filter(Boolean);
  return [
    context.join("\n"),
    `Pytanie: ${c.question.trim() || "(wpisz pytanie)"}`,
    "Odpowiedz krótko i konkretnie po polsku (2–4 zdania), według oficjalnych zasad tej gry. Jeśli zasady tego nie rozstrzygają albo nie masz pewności, napisz to wprost.",
  ].join("\n\n");
}

// ---------- nawigacja ----------

/** Partia z Przewodnikiem trwa w Przewodniku, aż zostanie zaliczony ostatni krok; potem arkusz. */
export function guideResumeHref(rec: M.MatchRecord): string {
  if (M.hasGuide(rec)) {
    const st = M.guideStateOf(rec)!;
    return st.finished ? `#/play/${rec.match_id}` : `#/guide/${rec.match_id}`;
  }
  return FC.resumeHref(rec);
}
