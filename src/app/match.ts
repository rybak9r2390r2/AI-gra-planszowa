// Logika partii bez DOM i bez IndexedDB: tworzenie partii, niemutujące zmiany wpisów,
// wybór nakładek. Testowana w Node (tests/app-match.test.ts).
import { calculateMatch, composeManifest, dispatchFlow, EMPTY_PERSISTED, exportFlowToScoreSheet, initGuide, replayFlow, sanitizeGuideState } from "../engine/index.ts";
import type { FlowEvent, FlowResult, FlowState, GameManifest, GuideState, MatchResult, MatchState, PersistedFlowState, Player, Row, RulePatch } from "../engine/index.ts";

export type MatchStatus = "active" | "finished";

/** Rekord partii w IndexedDB. manifest_snapshot jest zapisywany od startu partii. */
export interface MatchRecord extends MatchState {
  game_id: string;
  game_title: string;
  patch_titles: string[];
  status: MatchStatus;
  created_at: string;
  updated_at: string;
  finished_at?: string;
  manifest_snapshot: GameManifest;
  /**
   * Asystent Rozgrywki: lista zdarzeń (stan wylicza replayFlow). Brak = tryb „Tylko policz punkty”.
   * Przebieg (flow) pochodzi z manifest_snapshot, więc edycja szablonu nie zmienia trwającej partii.
   */
  flow_state?: PersistedFlowState;
  /**
   * Przewodnik Krok po Kroku: bieżący krok, dziennik ukończonych kroków i licznik rund.
   * Zapisywany po każdym „ZALICZONE”, Cofnij i skoku. Kroki pochodzą z manifest_snapshot.guide.
   */
  guide_state?: GuideState;
}

/** Tryb startu partii: sam arkusz, Asystent (silnik flow, tylko wznawianie starych partii) albo Przewodnik. */
export type StartMode = "score" | "assistant" | "guide";

export function newId(prefix: string): string {
  const rnd = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${rnd}`;
}

// ---------- wybór nakładek ----------

export function patchesFor(gameId: string, all: RulePatch[]): RulePatch[] {
  return all.filter((p) => p.target_game_id === gameId);
}

/** Domyślny wybór: z każdej exclusive_group pierwszy wariant (przełącznik radiowy nie może być pusty). */
export function defaultPatchSelection(available: RulePatch[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of available) {
    if (p.exclusive_group && !seen.has(p.exclusive_group)) {
      seen.add(p.exclusive_group);
      out.push(p.patch_id);
    }
  }
  return out;
}

/** Przełącza nakładkę. W exclusive_group zawsze zostaje dokładnie jedna (jak radio). */
export function togglePatch(selected: string[], patch: RulePatch, available: RulePatch[]): string[] {
  if (patch.exclusive_group) {
    const sameGroup = new Set(
      available.filter((p) => p.exclusive_group === patch.exclusive_group).map((p) => p.patch_id),
    );
    return [...selected.filter((id) => !sameGroup.has(id)), patch.patch_id];
  }
  return selected.includes(patch.patch_id)
    ? selected.filter((id) => id !== patch.patch_id)
    : [...selected, patch.patch_id];
}

export function composeFor(game: GameManifest, selected: string[], available: RulePatch[]): GameManifest {
  const chosen = available.filter((p) => selected.includes(p.patch_id));
  return composeManifest(game, chosen);
}

// ---------- tworzenie partii ----------

export function validatePlayers(manifest: GameManifest, players: Player[]): string | null {
  const names = players.map((p) => p.name.trim());
  if (names.some((n) => n === "")) return "Każdy gracz musi mieć imię.";
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return "Imiona graczy muszą być różne.";
  const { min, max } = manifest.meta.players;
  if (players.length < min || players.length > max) {
    return min === max ? `Ta konfiguracja wymaga ${min} graczy.` : `Liczba graczy musi wynosić od ${min} do ${max}.`;
  }
  return null;
}

export function createMatch(
  game: GameManifest,
  selected: string[],
  available: RulePatch[],
  players: Player[],
  now: Date = new Date(),
  o: { assistant?: boolean; guide?: boolean } = {},
): MatchRecord {
  const manifest = composeFor(game, selected, available);
  const err = validatePlayers(manifest, players);
  if (err) throw new Error(err);
  const iso = now.toISOString();
  const inputs: MatchState["inputs"] = {};
  for (const p of players) inputs[p.id] = {};
  return {
    match_id: newId("match"),
    date: iso.slice(0, 10),
    players: players.map((p) => ({ ...p, name: p.name.trim() })),
    active_patch_ids: available.filter((p) => selected.includes(p.patch_id)).map((p) => p.patch_id),
    patch_titles: available.filter((p) => selected.includes(p.patch_id)).map((p) => p.title),
    inputs,
    manual_bonuses: {},
    tie_breaker_inputs: {},
    game_id: game.meta.game_id,
    game_title: game.meta.title,
    status: "active",
    created_at: iso,
    updated_at: iso,
    manifest_snapshot: manifest,
    ...(o.assistant && manifest.flow ? { flow_state: { ...EMPTY_PERSISTED, events: [] } } : {}),
    ...(o.guide && manifest.guide ? { guide_state: initGuide(manifest.guide) } : {}),
  };
}

export function calculate(rec: MatchRecord): MatchResult {
  return calculateMatch(rec, rec.manifest_snapshot);
}

// ---------- zmiany wpisów (zawsze nowy obiekt) ----------

function touch(rec: MatchRecord, patch: Partial<MatchRecord>): MatchRecord {
  if (rec.status === "finished") throw new Error("Zakończonej partii nie można edytować.");
  return { ...rec, ...patch, updated_at: new Date().toISOString() };
}

export function getInput(rec: MatchRecord, pid: string, rowId: string): unknown {
  return rec.inputs[pid]?.[rowId];
}

export function setInput(rec: MatchRecord, pid: string, rowId: string, value: unknown): MatchRecord {
  const playerInputs = { ...(rec.inputs[pid] ?? {}) };
  if (value === undefined) delete playerInputs[rowId];
  else playerInputs[rowId] = value;
  return touch(rec, { inputs: { ...rec.inputs, [pid]: playerInputs } });
}

export function asList(value: unknown): number[] {
  if (Array.isArray(value)) return value.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  if (typeof value === "number" && Number.isFinite(value)) return [value];
  return [];
}

export function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function pushToList(rec: MatchRecord, pid: string, rowId: string, n: number): MatchRecord {
  return setInput(rec, pid, rowId, [...asList(getInput(rec, pid, rowId)), n]);
}

export function removeFromList(rec: MatchRecord, pid: string, rowId: string, index: number): MatchRecord {
  const list = asList(getInput(rec, pid, rowId));
  if (index < 0 || index >= list.length) return rec;
  return setInput(rec, pid, rowId, [...list.slice(0, index), ...list.slice(index + 1)]);
}

/** Cofa ostatni wpis (live_counter, additive_list, kafelki tras). */
export function undoLast(rec: MatchRecord, pid: string, rowId: string): MatchRecord {
  const list = asList(getInput(rec, pid, rowId));
  return list.length ? removeFromList(rec, pid, rowId, list.length - 1) : rec;
}

// ---------- round_tracker ----------

export function roundEntries(rec: MatchRecord, pid: string, rowId: string): unknown[] {
  const v = getInput(rec, pid, rowId);
  return Array.isArray(v) ? v : [];
}

/** Liczba rund do pokazania: stała z manifestu albo największa liczba wpisanych rund przy stole. */
export function roundCount(rec: MatchRecord, row: Row): number {
  if (typeof row.params.rounds === "number") return row.params.rounds;
  return Math.max(1, ...rec.players.map((p) => roundEntries(rec, p.id, row.id).length));
}

export function roundLabel(row: Row, index: number): string {
  const labels: unknown = row.params.round_labels;
  if (Array.isArray(labels) && typeof labels[index] === "string") return labels[index];
  return `${row.params.round_label_prefix ?? "Runda"} ${index + 1}`;
}

export function setRoundEntry(
  rec: MatchRecord,
  pid: string,
  row: Row,
  index: number,
  part: "main" | "penalty" | null,
  value: unknown,
): MatchRecord {
  const list = roundEntries(rec, pid, row.id).slice();
  while (list.length <= index) list.push(row.params.penalty_module ? {} : undefined);
  if (part) {
    const cur = list[index] && typeof list[index] === "object" && !Array.isArray(list[index]) ? (list[index] as object) : {};
    list[index] = { ...cur, [part]: value };
  } else {
    list[index] = value;
  }
  return setInput(rec, pid, row.id, list);
}

export function getRoundPart(rec: MatchRecord, pid: string, row: Row, index: number, part: "main" | "penalty" | null): unknown {
  const entry = roundEntries(rec, pid, row.id)[index];
  if (!part) return entry;
  return entry && typeof entry === "object" && !Array.isArray(entry) ? (entry as Record<string, unknown>)[part] : undefined;
}

// ---------- korekty ręczne i remisy ----------

export function addManualBonus(rec: MatchRecord, pid: string, points: number, note: string): MatchRecord {
  const list = [...(rec.manual_bonuses?.[pid] ?? []), { points, ...(note.trim() ? { note: note.trim() } : {}) }];
  return touch(rec, { manual_bonuses: { ...rec.manual_bonuses, [pid]: list } });
}

export function removeManualBonus(rec: MatchRecord, pid: string, index: number): MatchRecord {
  const list = (rec.manual_bonuses?.[pid] ?? []).filter((_, i) => i !== index);
  return touch(rec, { manual_bonuses: { ...rec.manual_bonuses, [pid]: list } });
}

export function setTieBreakerInput(rec: MatchRecord, tbId: string, pid: string, value: number): MatchRecord {
  const cur = rec.tie_breaker_inputs ?? {};
  return touch(rec, { tie_breaker_inputs: { ...cur, [tbId]: { ...(cur[tbId] ?? {}), [pid]: value } } });
}

export function finishMatch(rec: MatchRecord, now: Date = new Date()): MatchRecord {
  const done = touch(rec, {});
  return { ...done, status: "finished", finished_at: now.toISOString() };
}

// ---------- tryb solo ----------

/** Najlepszy wcześniejszy wynik solo w tej grze (zakończone partie z jednym człowiekiem i tym samym zestawem nakładek). */
export function soloPersonalBest(rec: MatchRecord, history: MatchRecord[]): number | undefined {
  const key = [...rec.active_patch_ids].sort().join("|");
  let best: number | undefined;
  for (const m of history) {
    if (m.match_id === rec.match_id || m.status !== "finished" || m.game_id !== rec.game_id) continue;
    if ([...m.active_patch_ids].sort().join("|") !== key) continue;
    const r = calculate(m);
    if (r.solo && (best === undefined || r.solo.score > best)) best = r.solo.score;
  }
  return best;
}

/** Wynik z uwzględnieniem rekordu osobistego (rekord nie jest zapisywany jako źródło prawdy). */
export function calculateWithHistory(rec: MatchRecord, history: MatchRecord[]): MatchResult {
  const best = soloPersonalBest(rec, history);
  return calculateMatch(best === undefined ? rec : { ...rec, solo_personal_best: best }, rec.manifest_snapshot);
}

// ---------- Asystent Rozgrywki ----------

export function hasAssistant(rec: MatchRecord): boolean {
  return !!rec.flow_state && !!rec.manifest_snapshot.flow;
}

/** Stan Asystenta wyliczony z zapisanych zdarzeń (null, gdy partia jest bez Asystenta). */
export function flowStateOf(rec: MatchRecord): { state: FlowState; skipped: number[] } | null {
  if (!hasAssistant(rec)) return null;
  return replayFlow(rec.manifest_snapshot.flow!, rec.players.map((p) => p.id), rec.flow_state!.events);
}

/** Jedno zdarzenie Asystenta (kliknięcie albo karta z czytnika). Odrzucone zdarzenie nie zmienia partii. */
export function flowDispatch(rec: MatchRecord, event: FlowEvent, current?: FlowState): { rec: MatchRecord; result: FlowResult } {
  if (!hasAssistant(rec)) throw new Error("Ta partia jest bez Asystenta Rozgrywki.");
  const result = dispatchFlow(rec.manifest_snapshot.flow!, rec.players.map((p) => p.id), rec.flow_state!, event, current);
  if (!result.ok) return { rec, result };
  return { rec: touch(rec, { flow_state: result.persisted }), result };
}

/**
 * Mostek do arkusza: wartości z Asystenta wypełniają odpowiadające im wiersze (pozostałe wpisy
 * zostają). Gracz może je potem dowolnie poprawić w arkuszu.
 */
export function applyFlowToScoreSheet(rec: MatchRecord, state?: FlowState): MatchRecord {
  if (!hasAssistant(rec)) return rec;
  const st = state ?? flowStateOf(rec)!.state;
  const exported = exportFlowToScoreSheet(rec.manifest_snapshot.flow!, st, rec.manifest_snapshot);
  const inputs: MatchState["inputs"] = {};
  for (const p of rec.players) inputs[p.id] = { ...(rec.inputs[p.id] ?? {}), ...(exported[p.id] ?? {}) };
  return touch(rec, { inputs });
}

// ---------- Przewodnik Krok po Kroku ----------

export function hasGuide(rec: MatchRecord): boolean {
  return !!rec.guide_state && !!rec.manifest_snapshot.guide;
}

/** Stan Przewodnika dopasowany do kroków partii (null, gdy partia jest bez Przewodnika). */
export function guideStateOf(rec: MatchRecord): GuideState | null {
  if (!hasGuide(rec)) return null;
  return sanitizeGuideState(rec.manifest_snapshot.guide!, rec.guide_state);
}

export function setGuideState(rec: MatchRecord, state: GuideState): MatchRecord {
  if (!hasGuide(rec)) throw new Error("Ta partia jest bez Przewodnika.");
  return touch(rec, { guide_state: state });
}
