import type { GameManifest, MatchResult, RulePatch } from "../engine/index.ts";
import * as D from "../ai/draft.ts";
import { GeminiError, GeminiProvider, validateAttachments } from "../ai/gemini.ts";
import { AiParseError, parseGameResponse, parsePatchResponse } from "../ai/parse.ts";
import { buildGamePrompt, buildPatchPrompt } from "../ai/prompts.ts";
import { importView, manageView, reviewView } from "./aiViews.ts";
import { Db, DEFAULT_AI_SETTINGS } from "./db.ts";
import type { AiSettings, GameInfo, PlayerRecord, Settings } from "./db.ts";
import { prepareAttachment } from "./media.ts";
import { initialBuffer } from "./controls.ts";
import { clear, h } from "./dom.ts";
import * as M from "./match.ts";
import { homeView, playView, resultsView, setupView } from "./views.ts";

type Route =
  | { name: "home" }
  | { name: "manage"; gameId: string }
  | { name: "import"; baseId: string | null }
  | { name: "review" }
  | { name: "edit"; kind: "game" | "patch"; id: string }
  | { name: "setup"; gameId: string }
  | { name: "play"; matchId: string }
  | { name: "results"; matchId: string };

interface SetupState {
  game: GameManifest;
  patches: RulePatch[];
  selected: string[];
  players: { id: string; name: string }[];
  error?: string;
}

export interface AiUi {
  mode: "paste" | "gemini";
  /** Gra bazowa dla parsera różnicowego (null = nowa gra). */
  base: GameManifest | null;
  gameName: string;
  patchName: string;
  patchType: "variant" | "expansion" | "solo";
  notes: string;
  fromKnowledge: boolean;
  attachInChat: boolean;
  response: string;
  files: File[];
  busy: boolean;
  error: string;
  keyInput: string;
  models: string[];
}

const freshAi = (mode: AiUi["mode"] = "paste"): AiUi => ({
  mode,
  base: null,
  gameName: "",
  patchName: "",
  patchType: "expansion",
  notes: "",
  fromKnowledge: false,
  attachInChat: true,
  response: "",
  files: [],
  busy: false,
  error: "",
  keyInput: "",
  models: [],
});

interface Ui {
  step: number;
  sheet: { pid: string; rowId: string } | null;
  buffer: string;
  round: number;
  manualNote: string;
  /** Ekran remisu jest otwarty do kliknięcia „Rozstrzygnij” (nie znika w trakcie wpisywania). */
  tieOpen: boolean;
  setup: SetupState | null;
  updateReady: boolean;
  offlineReady: boolean;
  ai: AiUi;
  draft: D.Draft | null;
  reviewError: string;
  fieldErrors: Record<string, string>;
  manage: { game: GameManifest; info: GameInfo; patches: { patch: RulePatch; info: GameInfo }[] } | null;
  toast: string;
}

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (parts[0] === "new" && parts[1]) return { name: "setup", gameId: parts[1] };
  if (parts[0] === "play" && parts[1]) return { name: "play", matchId: parts[1] };
  if (parts[0] === "results" && parts[1]) return { name: "results", matchId: parts[1] };
  if (parts[0] === "game" && parts[1]) return { name: "manage", gameId: parts[1] };
  if (parts[0] === "ai" && parts[1] === "new") return { name: "import", baseId: null };
  if (parts[0] === "ai" && parts[1] === "patch" && parts[2]) return { name: "import", baseId: parts[2] };
  if (parts[0] === "review") return { name: "review" };
  if (parts[0] === "edit" && (parts[1] === "game" || parts[1] === "patch") && parts[2]) return { name: "edit", kind: parts[1], id: parts[2] };
  return { name: "home" };
}

export class App {
  route: Route = { name: "home" };
  games: GameManifest[] = [];
  matches: M.MatchRecord[] = [];
  knownPlayers: PlayerRecord[] = [];
  match: M.MatchRecord | null = null;
  result: MatchResult | null = null;
  ui: Ui = { step: 0, sheet: null, buffer: "", round: 0, manualNote: "", tieOpen: false, setup: null, updateReady: false, offlineReady: false, ai: freshAi(), draft: null, reviewError: "", fieldErrors: {}, manage: null, toast: "" };
  aiSettings: AiSettings = { ...DEFAULT_AI_SETTINGS };
  private aiAbort: AbortController | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> = Promise.resolve();
  private wakeLock: WakeLockSentinel | null = null;
  private waitingWorker: ServiceWorker | null = null;
  private replay: { gameId: string; selected: string[]; names: string[] } | null = null;

  private root: HTMLElement;
  private db: Db;
  settings: Settings;

  constructor(root: HTMLElement, db: Db, settings: Settings) {
    this.root = root;
    this.db = db;
    this.settings = settings;
  }

  inActiveMatch(): boolean {
    return (this.route.name === "play" || this.route.name === "results") && this.match?.status === "active";
  }

  // ---------- routing ----------

  /** W trakcie przygotowania ekranu render() czeka (np. sygnał „offline gotowy” z Service Workera). */
  private navigating = 0;

  async navigate(): Promise<void> {
    this.navigating++;
    try {
      await this.navigateInner();
    } finally {
      this.navigating--;
    }
    if (!this.navigating && this.pendingRender) {
      this.pendingRender = false;
      this.render();
    }
  }

  private pendingRender = false;

  private async navigateInner(): Promise<void> {
    const route = parseRoute(location.hash);
    const prevMatch = this.match?.match_id;
    this.route = route;
    this.ui.sheet = null;
    try {
      if (route.name === "home") {
        this.match = null;
        [this.games, this.matches] = await Promise.all([this.db.listGames(), this.db.listMatches()]);
      } else if (route.name === "setup") {
        await this.prepareSetup(route.gameId);
      } else if (route.name === "manage") {
        if (!(await this.prepareManage(route.gameId))) return;
      } else if (route.name === "import") {
        if (!(await this.prepareImport(route.baseId))) return;
      } else if (route.name === "review") {
        this.ui.draft ??= await this.db.getDraft();
        if (!this.ui.draft) {
          location.hash = "#/";
          return;
        }
      } else if (route.name === "edit") {
        await this.openEditor(route.kind, route.id);
        return;
      } else {
        const m = await this.db.getMatch(route.matchId);
        if (!m) {
          location.hash = "#/";
          return;
        }
        if (prevMatch !== m.match_id) this.ui.step = 0;
        this.match = m;
        if (route.name === "results") this.matches = await this.db.listMatches();
        this.recalc();
        this.ui.tieOpen = route.name === "results" && m.status === "active" && !!this.result?.needs_tie_breaker;
      }
    } catch (e) {
      this.fatal(e);
      return;
    }
    this.navigating--;
    try {
      this.render();
    } finally {
      this.navigating++;
    }
    this.syncWakeLock();
    window.scrollTo(0, 0);
  }

  private async prepareSetup(gameId: string): Promise<void> {
    const game = await this.db.getGame(gameId);
    if (!game) {
      location.hash = "#/";
      return;
    }
    const patches = await this.db.patchesFor(gameId);
    this.knownPlayers = await this.db.listPlayers();
    const replay = this.replay?.gameId === gameId ? this.replay : null;
    this.replay = null;
    const names = replay?.names ?? [];
    const count = Math.max(names.length, Math.min(game.meta.players.max, Math.max(2, game.meta.players.min)));
    this.ui.setup = {
      game,
      patches,
      selected: replay?.selected ?? M.defaultPatchSelection(patches),
      players: Array.from({ length: count }, (_, i) => ({ id: M.newId("p"), name: names[i] ?? "" })),
    };
  }

  // ---------- renderowanie ----------

  render(): void {
    if (this.navigating) {
      this.pendingRender = true;
      return;
    }
    this.pendingRender = false;
    document.documentElement.dataset.theme = this.settings.theme;
    const scrollY = window.scrollY;
    clear(this.root);
    let view: HTMLElement;
    switch (this.route.name) {
      case "home":
        view = homeView(this);
        break;
      case "setup":
        if (!this.ui.setup) return;
        view = setupView(this);
        break;
      case "play":
        view = playView(this);
        break;
      case "results":
        view = resultsView(this);
        break;
      case "manage":
        view = manageView(this);
        break;
      case "import":
        view = importView(this);
        break;
      case "review":
        if (!this.ui.draft) return;
        view = reviewView(this);
        break;
      case "edit":
        return;
    }
    this.root.appendChild(view);
    if (this.ui.toast) this.root.appendChild(h("div", { class: "toast", role: "status", "data-testid": "toast" }, this.ui.toast));
    window.scrollTo(0, scrollY);
  }

  private recalc(): void {
    if (!this.match) return;
    this.result = this.route.name === "results" ? M.calculateWithHistory(this.match, this.matches) : M.calculate(this.match);
  }

  // ---------- partia ----------

  /** Każda zmiana: przeliczenie, natychmiastowy autozapis, odświeżenie widoku. */
  update(fn: (m: M.MatchRecord) => M.MatchRecord): void {
    if (!this.match || this.match.status !== "active") return;
    const next = fn(this.match);
    if (next === this.match) return;
    this.match = next;
    this.recalc();
    this.persist(next);
    this.render();
  }

  private persist(m: M.MatchRecord): void {
    // Zapisy w kolejce, żeby starszy stan nie nadpisał nowszego.
    this.saving = this.saving.then(() => this.db.saveMatch(m)).catch((e) => console.error("Autozapis nie powiódł się", e));
  }

  openSheet(pid: string, rowId: string): void {
    const row = this.match!.manifest_snapshot.rows.find((r) => r.id === rowId);
    const changingRow = this.ui.sheet?.rowId !== rowId;
    this.ui.sheet = { pid, rowId };
    if (changingRow) this.ui.round = 0;
    if (row?.module === "round_tracker") {
      const count = M.roundCount(this.match!, row);
      this.ui.round = Math.min(this.ui.round, row.params.rounds === "dynamic" ? count : count - 1);
      const sub = { module: row.params.sub_module ?? "direct_sum", params: row.params.sub_params ?? {} };
      this.ui.buffer = initialBuffer(sub, M.getRoundPart(this.match!, pid, row, this.ui.round, row.params.penalty_module ? "main" : null));
    } else {
      this.ui.buffer = row ? initialBuffer(row, M.getInput(this.match!, pid, rowId)) : "";
    }
    this.ui.manualNote = "";
    this.render();
  }

  closeSheet(): void {
    this.ui.sheet = null;
    this.ui.buffer = "";
    this.render();
  }

  async startMatch(): Promise<void> {
    const st = this.ui.setup!;
    const players = st.players.map((p) => ({ id: p.id, name: p.name.trim(), role: "human" as const }));
    let rec: M.MatchRecord;
    try {
      rec = M.createMatch(st.game, st.selected, st.patches, players);
    } catch (e) {
      st.error = (e as Error).message;
      this.render();
      return;
    }
    await this.db.saveMatch(rec);
    await this.db.rememberPlayers(players.map((p) => p.name));
    location.hash = `#/play/${rec.match_id}`;
  }

  async finishMatch(): Promise<void> {
    if (!this.match) return;
    const done = M.finishMatch(this.match);
    this.match = done;
    await this.saving;
    await this.db.saveMatch(done);
    this.matches = await this.db.listMatches();
    this.recalc();
    this.render();
    this.syncWakeLock();
  }

  playAgain(): void {
    if (!this.match) return;
    this.replay = { gameId: this.match.game_id, selected: this.match.active_patch_ids, names: this.match.players.map((p) => p.name) };
    location.hash = `#/new/${encodeURIComponent(this.match.game_id)}`;
  }

  async deleteMatch(): Promise<void> {
    if (!this.match || !confirm("Usunąć tę partię z historii? Tej operacji nie można cofnąć.")) return;
    await this.db.deleteMatch(this.match.match_id);
    location.hash = "#/";
  }

  async saveSettings(s: Settings): Promise<void> {
    this.settings = s;
    this.render();
    this.syncWakeLock();
    await this.db.saveSettings(s);
  }

  toast(msg: string): void {
    this.ui.toast = msg;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.ui.toast = "";
      this.render();
    }, 3500);
    this.render();
  }

  // ---------- Biblioteka: zarządzanie szablonami ----------

  private async prepareManage(gameId: string): Promise<boolean> {
    const game = await this.db.getGame(gameId);
    const info = await this.db.gameInfo(gameId);
    if (!game || !info) {
      location.hash = "#/";
      return false;
    }
    const patches = await this.db.patchesFor(gameId);
    const infos = await Promise.all(patches.map((p) => this.db.patchInfo(p.patch_id)));
    this.ui.manage = { game, info, patches: patches.map((patch, i) => ({ patch, info: infos[i]! })) };
    return true;
  }

  private async openEditor(kind: "game" | "patch", id: string): Promise<void> {
    this.ui.fieldErrors = {};
    this.ui.reviewError = "";
    if (kind === "game") {
      const g = await this.db.getGame(id);
      if (!g) return void (location.hash = "#/");
      await this.setDraft(D.newGameDraft(g, undefined, [], id, "manual"), false);
    } else {
      const p = await this.db.getPatch(id);
      const base = p ? await this.db.getGame(p.target_game_id) : undefined;
      if (!p || !base) return void (location.hash = "#/");
      await this.setDraft(D.newPatchDraft(p, base, undefined, [], id, "manual"), false);
    }
    location.replace("#/review");
  }

  async deleteGame(id: string, restore: boolean): Promise<void> {
    const msg = restore
      ? "Przywrócić oryginalny szablon z pakietu? Twoje zmiany w szablonie zostaną utracone (historia partii zostaje)."
      : "Usunąć tę grę i jej własne nakładki z biblioteki? Historia rozegranych partii zostaje.";
    if (!confirm(msg)) return;
    const r = await this.db.deleteGame(id);
    if (r === "restored") {
      this.toast("Przywrócono oryginał.");
      await this.navigate();
    } else {
      this.ui.toast = "Usunięto grę.";
      location.hash = "#/";
    }
  }

  async deletePatch(id: string, restore: boolean): Promise<void> {
    if (!confirm(restore ? "Przywrócić oryginalną nakładkę z pakietu?" : "Usunąć tę nakładkę?")) return;
    await this.db.deletePatch(id);
    this.toast(restore ? "Przywrócono oryginał." : "Usunięto nakładkę.");
    await this.navigate();
  }

  // ---------- Import przez AI ----------

  private async prepareImport(baseId: string | null): Promise<boolean> {
    const base = baseId ? ((await this.db.getGame(baseId)) ?? null) : null;
    if (baseId && !base) {
      location.hash = "#/";
      return false;
    }
    this.aiSettings = await this.db.getAiSettings();
    const sameTarget = (this.ui.ai.base?.meta.game_id ?? null) === (base?.meta.game_id ?? null);
    if (!sameTarget || this.ui.ai.busy) this.ui.ai = freshAi(this.aiSettings.gemini_api_key ? "gemini" : "paste");
    this.ui.ai.base = base;
    this.ui.ai.error = "";
    return true;
  }

  currentPrompt(): string {
    const a = this.ui.ai;
    const hasAttachments = a.mode === "gemini" ? a.files.length > 0 : a.attachInChat;
    if (a.base) {
      return buildPatchPrompt(a.base, { patchName: a.patchName, type: a.patchType, notes: a.notes, hasAttachments });
    }
    return buildGamePrompt({ gameName: a.gameName, notes: a.notes, hasAttachments, fromKnowledge: a.fromKnowledge });
  }

  /** Odpowiedź AI (wklejona lub z Gemini) → sanityzacja → Ekran Weryfikacji. */
  private async acceptResponse(text: string): Promise<void> {
    const a = this.ui.ai;
    try {
      let draft: D.Draft;
      if (a.base) {
        const r = parsePatchResponse(text, a.base);
        if (a.patchName.trim() && (!r.patch.title || r.patch.title === "Nowa nakładka")) r.patch.title = a.patchName.trim();
        draft = D.newPatchDraft(r.patch, a.base, r.audit, r.warnings);
      } else {
        const r = parseGameResponse(text);
        draft = D.newGameDraft(r.manifest, r.audit, r.warnings);
      }
      this.ui.fieldErrors = {};
      this.ui.reviewError = "";
      await this.setDraft(draft, false);
      location.hash = "#/review";
    } catch (e) {
      a.error = e instanceof AiParseError ? e.message : `Nie udało się odczytać odpowiedzi: ${(e as Error).message}`;
      this.render();
    }
  }

  async parsePasted(): Promise<void> {
    const text = this.ui.ai.response;
    if (!text.trim()) {
      this.ui.ai.error = "Wklej najpierw odpowiedź AI.";
      return this.render();
    }
    await this.acceptResponse(text);
  }

  async saveAiSettings(s: AiSettings): Promise<void> {
    this.aiSettings = s;
    await this.db.saveAiSettings(s);
    this.render();
  }

  async saveApiKey(): Promise<void> {
    const key = this.ui.ai.keyInput.trim();
    if (!key) return this.toast("Wpisz klucz API.");
    await this.saveAiSettings({ ...this.aiSettings, gemini_api_key: key });
    this.ui.ai.keyInput = "";
    this.toast("Klucz zapisany na tym urządzeniu.");
  }

  async forgetApiKey(): Promise<void> {
    if (!confirm("Usunąć klucz API z tego urządzenia?")) return;
    await this.saveAiSettings({ ...this.aiSettings, gemini_api_key: "" });
    this.toast("Klucz usunięty.");
  }

  private provider(): GeminiProvider {
    return new GeminiProvider({ apiKey: this.aiSettings.gemini_api_key, model: this.aiSettings.gemini_model });
  }

  async checkGemini(): Promise<void> {
    try {
      this.ui.ai.models = await this.provider().listModels();
      this.toast(`Klucz działa. Dostępne modele: ${this.ui.ai.models.length}.`);
    } catch (e) {
      this.ui.ai.error = (e as Error).message;
      this.render();
    }
  }

  async runGemini(): Promise<void> {
    const a = this.ui.ai;
    a.error = "";
    if (!a.files.length && !a.notes.trim() && !(a.fromKnowledge && a.gameName.trim())) {
      a.error = "Dodaj PDF lub zdjęcia instrukcji, wklej tekst zasad albo zaznacz tryb „z wiedzy AI” i podaj nazwę gry.";
      return this.render();
    }
    a.busy = true;
    this.render();
    this.aiAbort = new AbortController();
    try {
      const attachments = await Promise.all(a.files.map(prepareAttachment));
      const errors = validateAttachments(attachments);
      if (errors.length) throw new Error(errors.join(" "));
      const text = await this.provider().generate({ prompt: this.currentPrompt(), attachments, signal: this.aiAbort.signal });
      a.busy = false;
      a.response = text;
      await this.acceptResponse(text);
    } catch (e) {
      a.busy = false;
      if (e instanceof GeminiError && e.kind === "aborted") a.error = "";
      else a.error = (e as Error).message;
      this.render();
    } finally {
      this.aiAbort = null;
    }
  }

  abortGemini(): void {
    this.aiAbort?.abort();
  }

  // ---------- Ekran Weryfikacji ----------

  async setDraft(d: D.Draft, render = true): Promise<void> {
    this.ui.draft = d;
    this.ui.reviewError = "";
    if (render) this.render();
    await this.db.saveDraft(d);
  }

  async discardDraft(): Promise<void> {
    if (!confirm("Odrzucić zmiany?")) return;
    const d = this.ui.draft;
    this.ui.draft = null;
    await this.db.saveDraft(null);
    location.hash = d?.kind === "patch" ? `#/game/${encodeURIComponent(d.base.meta.game_id)}` : d?.editing_id ? `#/game/${encodeURIComponent(d.editing_id)}` : "#/";
  }

  async saveDraftToLibrary(): Promise<void> {
    const d = this.ui.draft;
    if (!d) return;
    let fin: ReturnType<typeof D.finalizeDraft>;
    try {
      fin = D.finalizeDraft(d);
    } catch (e) {
      this.ui.reviewError = (e as Error).message;
      return this.render();
    }
    let gameId: string;
    const notes: string[] = [];
    if (fin.kind === "game") {
      gameId = fin.manifest.meta.game_id;
      if (!d.editing_id && (await this.db.hasGame(gameId)) && !confirm(`Gra „${gameId}” jest już w bibliotece. Zastąpić ją?`)) return;
      if (d.editing_id && d.editing_id !== gameId) {
        this.ui.reviewError = "Identyfikator edytowanej gry nie może się zmienić.";
        return this.render();
      }
      await this.db.saveGame(fin.manifest);
      // Nakładki odwołują się do wierszy gry: sprawdzamy, czy nadal się nakładają.
      for (const p of await this.db.patchesFor(gameId)) {
        try {
          M.composeFor(fin.manifest, [p.patch_id], [p]);
        } catch (e) {
          notes.push(`„${p.title}”: ${(e as Error).message}`);
        }
      }
    } else {
      gameId = fin.patch.target_game_id;
      if (!d.editing_id && (await this.db.hasPatch(fin.patch.patch_id)) && !confirm(`Nakładka „${fin.patch.patch_id}” już istnieje. Zastąpić ją?`)) return;
      await this.db.savePatch(fin.patch);
    }
    this.ui.draft = null;
    await this.db.saveDraft(null);
    this.ui.toast = notes.length ? `Zapisano. Uwaga, nakładki wymagają poprawy: ${notes.join("; ")}` : "Zapisano w bibliotece.";
    location.hash = `#/game/${encodeURIComponent(gameId)}`;
  }

  // ---------- Screen Wake Lock ----------

  async syncWakeLock(): Promise<void> {
    const want = this.settings.wake_lock && this.inActiveMatch() && document.visibilityState === "visible";
    try {
      if (want && !this.wakeLock && "wakeLock" in navigator) {
        this.wakeLock = await navigator.wakeLock.request("screen");
        this.wakeLock.addEventListener("release", () => (this.wakeLock = null));
      } else if (!want && this.wakeLock) {
        await this.wakeLock.release();
        this.wakeLock = null;
      }
    } catch {
      // Brak uprawnień lub niskiej baterii: kalkulator działa dalej bez blokady.
    }
  }

  // ---------- Service Worker ----------

  async registerServiceWorker(): Promise<void> {
    if (!("serviceWorker" in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.register("./sw.js");
      await navigator.serviceWorker.ready;
      this.ui.offlineReady = true;
      const markWaiting = (w: ServiceWorker | null) => {
        if (!w || !navigator.serviceWorker.controller) return;
        this.waitingWorker = w;
        this.ui.updateReady = true;
        this.render();
      };
      const track = (w: ServiceWorker | null) =>
        w?.addEventListener("statechange", () => w.state === "installed" && markWaiting(w));
      markWaiting(reg.waiting);
      track(reg.installing);
      reg.addEventListener("updatefound", () => track(reg.installing));
      this.render();
    } catch (e) {
      console.warn("Service Worker niedostępny", e);
    }
  }

  /** Aktualizacja tylko na wyraźne żądanie i nigdy w trakcie aktywnej partii. */
  applyUpdate(): void {
    if (!this.waitingWorker || this.inActiveMatch()) return;
    navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
    this.waitingWorker.postMessage({ type: "SKIP_WAITING" });
  }

  fatal(e: unknown): void {
    console.error(e);
    clear(this.root);
    this.root.appendChild(
      h("main", { class: "page" }, h("h1", null, "Coś poszło nie tak"), h("p", { class: "error" }, String((e as Error)?.message ?? e)), h("a", { class: "btn", href: "#/" }, "Wróć")),
    );
  }
}

async function boot(): Promise<void> {
  const root = document.getElementById("app")!;
  let db: Db;
  try {
    db = await Db.open();
  } catch (e) {
    root.textContent = `Nie można otworzyć pamięci lokalnej (IndexedDB): ${(e as Error).message}`;
    return;
  }
  const app = new App(root, db, await db.getSettings());
  app.aiSettings = await db.getAiSettings();
  (globalThis as any).__app = app;
  window.addEventListener("hashchange", () => app.navigate());
  document.addEventListener("visibilitychange", () => app.syncWakeLock());
  await app.navigate();
  app.registerServiceWorker();
}

if (typeof document !== "undefined") boot();
