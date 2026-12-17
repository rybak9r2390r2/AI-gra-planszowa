// Walidacja i sanityzacja Przewodnika (z szablonu, nakładki, pliku .json albo w przyszłości z AI).
// Naprawia typy i usuwa śmieci z ostrzeżeniem; nigdy nie rzuca. Forma kanoniczna jest stała
// (sanitizeGuide(sanitizeGuide(x)) = sanitizeGuide(x)). Bez DOM i bez Node.
import type { GameGuideSpec, GuideActionCard, GuidePatch, GuideState, GuideStep, GuideStepExtension, GuideStepKind } from "./guideTypes.ts";
import { GUIDE_STEP_KINDS } from "./guideTypes.ts";
import { initGuide } from "./guide.ts";

export const GUIDE_LIMITS = {
  steps: 60,
  actions: 6,
  actionSteps: 4,
  details: 12,
  aliases: 8,
  title: 120,
  label: 60,
  text: 1200,
  short: 400,
} as const;

const str = (x: unknown, max: number = GUIDE_LIMITS.short): string => (typeof x === "string" ? x.trim().slice(0, max).trim() : "");

const idOf = (x: unknown): string =>
  str(x, 80)
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => ({ ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" })[c]!)
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");

function strings(x: unknown, max: number, len: number = GUIDE_LIMITS.short): string[] {
  return (Array.isArray(x) ? x : typeof x === "string" ? [x] : []).map((s) => str(s, len)).filter(Boolean).slice(0, max);
}

function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  for (let k = 2; used.has(id); k++) id = `${base}_${k}`;
  used.add(id);
  return id;
}

function sanitizeAction(raw: any, used: Set<string>, w: string[], ctx: string): GuideActionCard | null {
  if (!raw || typeof raw !== "object" || !str(raw.title, GUIDE_LIMITS.label)) {
    w.push(`${ctx}: pominięto kafelek akcji bez tytułu.`);
    return null;
  }
  const title = str(raw.title, GUIDE_LIMITS.label);
  const a: GuideActionCard = { id: uniqueId(idOf(raw.id) || idOf(title) || `akcja_${used.size + 1}`, used), title, steps: [] };
  if (str(raw.icon, 8)) a.icon = str(raw.icon, 8);
  if (str(raw.subtitle, GUIDE_LIMITS.label)) a.subtitle = str(raw.subtitle, GUIDE_LIMITS.label);
  const all = strings(raw.steps, 20);
  if (all.length > GUIDE_LIMITS.actionSteps) w.push(`${ctx}, kafelek „${title}”: przycięto do ${GUIDE_LIMITS.actionSteps} punktów.`);
  a.steps = all.slice(0, GUIDE_LIMITS.actionSteps);
  if (str(raw.reminder)) a.reminder = str(raw.reminder);
  const aliases = strings(raw.voice_aliases, GUIDE_LIMITS.aliases, 40);
  if (aliases.length) a.voice_aliases = aliases;
  return a;
}

function sanitizeStep(raw: any, used: Set<string>, w: string[], n: number): GuideStep | null {
  if (!raw || typeof raw !== "object") {
    w.push(`Przewodnik: pominięto krok ${n}, który nie jest obiektem.`);
    return null;
  }
  const title = str(raw.title, GUIDE_LIMITS.title);
  if (!title) {
    w.push(`Przewodnik: pominięto krok ${n} bez tytułu.`);
    return null;
  }
  const kind: GuideStepKind = GUIDE_STEP_KINDS.includes(raw.kind) ? raw.kind : "setup";
  if (raw.kind !== undefined && raw.kind !== kind) w.push(`Przewodnik, krok „${title}”: nieznany rodzaj „${String(raw.kind)}”, użyto „setup”.`);
  const id = uniqueId(idOf(raw.id) || `krok_${n}`, used);
  const step: GuideStep = {
    id,
    phaseLabel: str(raw.phaseLabel, GUIDE_LIMITS.label) || defaultPhase(kind),
    kind,
    title,
    description: str(raw.description, GUIDE_LIMITS.text),
  };
  if (str(raw.example)) step.example = str(raw.example);
  const details = strings(raw.details, GUIDE_LIMITS.details);
  if (details.length) step.details = details;
  if (Array.isArray(raw.actions)) {
    const ids = new Set<string>();
    if (raw.actions.length > GUIDE_LIMITS.actions) w.push(`Przewodnik, krok „${title}”: przycięto do ${GUIDE_LIMITS.actions} kafelków akcji.`);
    const actions = raw.actions.slice(0, GUIDE_LIMITS.actions).map((a: unknown) => sanitizeAction(a, ids, w, `Przewodnik, krok „${title}”`)).filter(Boolean) as GuideActionCard[];
    if (actions.length) step.actions = actions;
  }
  if (str(raw.doneLabel, GUIDE_LIMITS.label)) step.doneLabel = str(raw.doneLabel, GUIDE_LIMITS.label);
  if (idOf(raw.repeatLoopTargetId)) step.repeatLoopTargetId = idOf(raw.repeatLoopTargetId);
  if (str(raw.repeatLabel, GUIDE_LIMITS.label)) step.repeatLabel = str(raw.repeatLabel, GUIDE_LIMITS.label);
  return step;
}

function defaultPhase(kind: GuideStepKind): string {
  return { setup: "PRZYGOTOWANIE", turn: "RUNDA", round_end: "KONIEC RUNDY", game_end: "KONIEC GRY" }[kind];
}

/** Przewodnik w formie kanonicznej albo undefined (brak kroków = brak przewodnika). */
export function sanitizeGuide(raw: unknown, w: string[] = []): GameGuideSpec | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, any>;
  const list = Array.isArray(r.steps) ? r.steps : [];
  if (list.length > GUIDE_LIMITS.steps) w.push(`Przewodnik: przycięto do ${GUIDE_LIMITS.steps} kroków.`);
  const used = new Set<string>();
  const steps = list.slice(0, GUIDE_LIMITS.steps).map((s: unknown, i: number) => sanitizeStep(s, used, w, i + 1)).filter(Boolean) as GuideStep[];
  if (!steps.length) {
    w.push("Przewodnik bez kroków został pominięty.");
    return undefined;
  }
  for (const s of steps) {
    if (s.repeatLoopTargetId && !used.has(s.repeatLoopTargetId)) {
      w.push(`Przewodnik, krok „${s.title}”: pętla rund wskazuje nieistniejący krok „${s.repeatLoopTargetId}”, usunięto.`);
      delete s.repeatLoopTargetId;
    }
    if (!s.repeatLoopTargetId) delete s.repeatLabel;
  }
  return { version: 1, steps };
}

export function sanitizeGuidePatch(raw: unknown, w: string[] = []): GuidePatch | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, any>;
  const out: GuidePatch = {};
  if (r.replace) {
    const g = sanitizeGuide(r.replace, w);
    if (g) out.replace = g;
  }
  const ext: GuideStepExtension[] = [];
  for (const e of Array.isArray(r.extend_steps) ? r.extend_steps : []) {
    const details = strings(e?.details, GUIDE_LIMITS.details);
    const step_id = idOf(e?.step_id);
    const kind = GUIDE_STEP_KINDS.includes(e?.kind) ? (e.kind as GuideStepKind) : undefined;
    if (!details.length || (!step_id && !kind)) {
      w.push("Przewodnik: pominięto dopisek bez kroku albo bez treści.");
      continue;
    }
    ext.push({ ...(step_id ? { step_id } : {}), ...(kind && !step_id ? { kind } : {}), details });
  }
  if (ext.length) out.extend_steps = ext;
  return Object.keys(out).length ? out : undefined;
}

/**
 * Nakłada dopiski na przewodnik gry bazowej. Celowo pobłażliwe (przewodnik to pomoc, nie może
 * zablokować startu gry): dopisek do nieistniejącego kroku albo gry bez przewodnika jest pomijany.
 */
export function applyGuidePatch(base: GameGuideSpec | undefined, patch: GuidePatch): GameGuideSpec | undefined {
  const src = patch.replace ?? base;
  if (!src) return undefined;
  const g: GameGuideSpec = JSON.parse(JSON.stringify(src));
  for (const e of patch.extend_steps ?? []) {
    for (const s of g.steps) {
      if (e.step_id ? s.id !== e.step_id : s.kind !== e.kind) continue;
      const merged = [...(s.details ?? []), ...e.details.filter((d) => !(s.details ?? []).includes(d))];
      s.details = merged.slice(0, GUIDE_LIMITS.details);
    }
  }
  return g;
}

/** Dopiski nakładki, które nie trafią w żaden krok gry bazowej (do ostrzeżeń w sanitizePatch). */
export function unmatchedGuideExtensions(base: GameGuideSpec | undefined, patch: GuidePatch): GuideStepExtension[] {
  const g = patch.replace ?? base;
  if (!g) return patch.extend_steps ?? [];
  return (patch.extend_steps ?? []).filter((e) => !g.steps.some((s) => (e.step_id ? s.id === e.step_id : s.kind === e.kind)));
}

/**
 * Zapisany stan przewodnika (IndexedDB, kopia zapasowa) dopasowany do kroków partii.
 * Nieznany bieżący krok albo zły kształt: start od pierwszego kroku. Wpisy dziennika
 * z nieistniejącymi krokami są pomijane.
 */
export function sanitizeGuideState(spec: GameGuideSpec, raw: unknown): GuideState {
  const fresh = initGuide(spec);
  if (!raw || typeof raw !== "object") return fresh;
  const r = raw as Record<string, any>;
  const known = new Set(spec.steps.map((s) => s.id));
  if (typeof r.currentStepId !== "string" || !known.has(r.currentStepId)) return fresh;
  const rc = typeof r.roundCounter === "number" && Number.isInteger(r.roundCounter) && r.roundCounter >= 1 ? r.roundCounter : 1;
  const ids: string[] = [];
  const rounds: number[] = [];
  const list = Array.isArray(r.completedStepIds) ? r.completedStepIds : [];
  list.forEach((id: unknown, i: number) => {
    if (typeof id !== "string" || !known.has(id)) return;
    const n = Array.isArray(r.completedRounds) ? r.completedRounds[i] : undefined;
    ids.push(id);
    rounds.push(typeof n === "number" && Number.isInteger(n) && n >= 1 ? n : rc);
  });
  return { currentStepId: r.currentStepId, completedStepIds: ids, roundCounter: rc, completedRounds: rounds, ...(r.finished === true ? { finished: true } : {}) };
}
