// Przejścia Przewodnika Krok po Kroku: czyste, niemutujące funkcje (każda zwraca nowy stan).
// Nic tu nie blokuje: „ZALICZONE” zawsze przechodzi dalej, a Cofnij / skok działają w każdej chwili.
// Bez DOM i bez Node (tsconfig.engine.json).
import type { GameGuideSpec, GuideState, GuideStep } from "./guideTypes.ts";

/** Token w phaseLabel / title / description / doneLabel zastępowany numerem rundy. */
export const ROUND_TOKEN = "{N}";

export function initGuide(spec: GameGuideSpec): GuideState {
  const first = spec.steps[0];
  if (!first) throw new Error("Przewodnik nie ma żadnego kroku.");
  return { currentStepId: first.id, completedStepIds: [], roundCounter: 1, completedRounds: [] };
}

export function stepIndex(spec: GameGuideSpec, stepId: string): number {
  return spec.steps.findIndex((s) => s.id === stepId);
}

/** Bieżący krok (nieznane id = pierwszy krok, żeby przewodnik zawsze coś pokazał). */
export function currentStep(spec: GameGuideSpec, state: GuideState): GuideStep {
  return spec.steps[Math.max(0, stepIndex(spec, state.currentStepId))];
}

function rounds(state: GuideState): number[] {
  return state.completedStepIds.map((_, i) => state.completedRounds?.[i] ?? state.roundCounter);
}

function logged(state: GuideState): Pick<GuideState, "completedStepIds" | "completedRounds"> {
  return {
    completedStepIds: [...state.completedStepIds, state.currentStepId],
    completedRounds: [...rounds(state), state.roundCounter],
  };
}

/**
 * „ZALICZONE — DALEJ”: zapisuje bieżący krok jako ukończony i przechodzi do następnego.
 * Ostatni krok kończy przewodnik (finished: true → Arkusz Punktów).
 */
export function completeCurrentStep(spec: GameGuideSpec, state: GuideState): { state: GuideState; finished: boolean } {
  if (state.finished) return { state, finished: true };
  const idx = Math.max(0, stepIndex(spec, state.currentStepId));
  const cur = spec.steps[idx];
  const base = { ...state, currentStepId: cur.id };
  const next = spec.steps[idx + 1];
  if (!next) return { state: { ...base, ...logged(base), finished: true }, finished: true };
  const { finished: _f, ...rest } = base;
  return { state: { ...rest, ...logged(base), currentStepId: next.id }, finished: false };
}

/**
 * Kolejna runda w grach bez stałej liczby rund: krok z repeatLoopTargetId wraca do startu rundy
 * i podbija roundCounter. Krok bez pętli: stan bez zmian.
 */
export function repeatRound(spec: GameGuideSpec, state: GuideState): GuideState {
  const cur = currentStep(spec, state);
  const target = cur.repeatLoopTargetId;
  if (!target || stepIndex(spec, target) < 0) return state;
  const base = { ...state, currentStepId: cur.id };
  const { finished: _f, ...rest } = base;
  return { ...rest, ...logged(base), currentStepId: target, roundCounter: state.roundCounter + 1 };
}

/** Cofnij: wraca do ostatnio zaliczonego kroku (i do jego rundy). Pusty dziennik: bez zmian. */
export function undoLastStep(spec: GameGuideSpec, state: GuideState): GuideState {
  const n = state.completedStepIds.length;
  if (!n) return state;
  return rewindTo(spec, state, n - 1);
}

/** Historia: cofnięcie do wybranego wpisu dziennika (on i wszystkie późniejsze przestają być zaliczone). */
export function rewindTo(_spec: GameGuideSpec, state: GuideState, logIndex: number): GuideState {
  const n = state.completedStepIds.length;
  if (!Number.isInteger(logIndex) || logIndex < 0 || logIndex >= n) return state;
  const r = rounds(state);
  return {
    currentStepId: state.completedStepIds[logIndex],
    completedStepIds: state.completedStepIds.slice(0, logIndex),
    roundCounter: r[logIndex],
    completedRounds: r.slice(0, logIndex),
  };
}

/**
 * Skok do dowolnego kroku (mapa etapów, lista DALEJ). Dziennik zostaje bez zmian, więc
 * Cofnij nadal wraca do ostatnio zaliczonego kroku. Nieznane id: bez zmian.
 */
export function jumpToStep(spec: GameGuideSpec, state: GuideState, stepId: string): GuideState {
  if (stepIndex(spec, stepId) < 0) return state;
  const { finished: _f, ...rest } = state;
  return { ...rest, currentStepId: stepId };
}

/** Zastępuje „{N}” numerem rundy. */
export function withRound(text: string, round: number): string {
  return text.split(ROUND_TOKEN).join(String(round));
}

/** Krok z podstawionym numerem rundy (do wyświetlenia i lektora). */
export function resolveStep(step: GuideStep, round: number): GuideStep {
  const out: GuideStep = { ...step, phaseLabel: withRound(step.phaseLabel, round), title: withRound(step.title, round), description: withRound(step.description, round) };
  if (step.example !== undefined) out.example = withRound(step.example, round);
  if (step.doneLabel !== undefined) out.doneLabel = withRound(step.doneLabel, round);
  if (step.repeatLabel !== undefined) out.repeatLabel = withRound(step.repeatLabel, round);
  if (step.details) out.details = step.details.map((d) => withRound(d, round));
  return out;
}
