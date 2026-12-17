import type { GameManifest, MatchResult, RulePatch } from "../engine/index.ts";
import * as D from "../ai/draft.ts";
import { GeminiError, GeminiProvider, validateAttachments } from "../ai/gemini.ts";
import { AiParseError, parseGameResponse, parsePatchResponse } from "../ai/parse.ts";
import { buildGamePrompt, buildPatchPrompt } from "../ai/prompts.ts";
import { importView, manageView, reviewView } from "./aiViews.ts";
import { Db, DEFAULT_AI_SETTINGS } from "./db.ts";
import type { AiSettings, GameInfo, PlayerRecord, Settings } from "./db.ts";
import { prepareAttachment } from "./media.ts";
import { RenderGate } from "./renderGate.ts";
import { applyMerge, backupBundle, bundleFileName, gameBundle, parseBundle, planMerge, setAllConflicts, setDecision } from "../share/bundle.ts";
import type { Bundle, Decision, ItemKind, MatchLike, MergeItem } from "../share/bundle.ts";
import { extractImportPayload, packJson, unpackJson } from "../share/codec.ts";
import { encodeQr, QrTooLongError, qrToSvg } from "../share/qr.ts";
import { importDataView, shareView, statsView } from "./shareViews.ts";
import { computeStats } from "./stats.ts";
import type { Stats, StatsFilter } from "./stats.ts";
import { applyVoice, parseVoice } from "./voice.ts";
import type { VoiceCommand } from "./voice.ts";
import { listenOnce, speak, speechOutSupported, speechSupported, stopSpeaking } from "./speech.ts";
import { canvasToPng, drawPodium, podiumFileName, podiumModel } from "./podium.ts";
import { exportableSettings } from "./db.ts";
import { initialBuffer } from "./controls.ts";
import { clear, h } from "./dom.ts";
import * as M from "./match.ts";
import { homeView, playView, resultsView, setupView } from "./views.ts";
import { ask } from "./dialog.ts";
import { matchFlowCommand } from "./flowVoice.ts";
import * as FC from "./flowController.ts";
import { flowView } from "./flowView.ts";
import type { VoiceAction } from "./flowView.ts";
import type { FlowEvent, FlowState, GuideState } from "../engine/index.ts";
import { currentStep, resolveStep } from "../engine/index.ts";
import * as GC from "./guideController.ts";
import { guideView } from "./guideView.ts";
import { parseGuideCommand } from "./guideVoice.ts";

type Route =
  | { name: "home" }
  | { name: "manage"; gameId: string }
  | { name: "import"; baseId: string | null }
  | { name: "review" }
  | { name: "edit"; kind: "game" | "patch"; id: string }
  | { name: "share"; gameId: string }
  | { name: "import-data" }
  | { name: "incoming"; payload: string }
  | { name: "stats" }
  | { name: "setup"; gameId: string }
  | { name: "play"; matchId: string }
  | { name: "assist"; matchId: string }
  | { name: "guide"; matchId: string }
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
  share: { game: GameManifest; patches: RulePatch[]; patchCount: number; link: string; qrSvg: string; qrError: string; hasFlow: boolean } | null;
  importer: { bundle: Bundle | null; warnings: string[]; plan: MergeItem[]; source: string; error: string; linkInput: string } | null;
  stats: { filter: StatsFilter; data: Stats | null };
  voice: VoiceUi;
  podium: { url: string; blob: Blob; name: string } | null;
  flow: FlowUi;
  guide: GuideUi;
}

/** Stan ekranu Przewodnika, który nie jest zapisem partii (zakładka, rozwinięcia, modal AI). */
export interface GuideUi {
  matchId: string;
  tab: GC.GuideTab;
  /** Rozwinięta sekcja „👁 Szczegóły / Dodatki”. */
  details: boolean;
  /** Otwarty opis kafelka akcji. */
  action: string | null;
  olderOpen: boolean;
  upcomingOpen: boolean;
  /** Podgląd kroku z listy DALEJ. */
  preview: string | null;
  listening: boolean;
  reading: boolean;
  ai: { question: string; file: File | null; busy: boolean; answer: string; error: string } | null;
}

const freshGuideUi = (matchId = ""): GuideUi => ({
  matchId,
  tab: "guide",
  details: false,
  action: null,
  olderOpen: false,
  upcomingOpen: false,
  preview: null,
  listening: false,
  reading: false,
  ai: null,
});

/** Stan ekranu Asystenta, który nie jest zdarzeniem gry (zakładka, karta kreatora, odhaczenia). */
export interface FlowUi extends FC.WizardUi {
  matchId: string;
  /** Odhaczone punkty checklist (tylko pomoc wzrokowa, nie blokują gry). */
  checks: string[];
  /** Tury jednoczesne: wybrany gracz. */
  actor: string | null;
  tab: FC.FlowTab;
  settingsOpen: boolean;
  listening: boolean;
  voiceOutSupported: boolean;
}

const freshFlowUi = (matchId = ""): FlowUi => ({
  matchId,
  checks: [],
  closing: false,
  actor: null,
  tab: "now",
  settingsOpen: false,
  listening: false,
  voiceOutSupported: speechOutSupported(),
  step: 0,
  key: "",
  answer: null,
  actionEvent: null,
});

export interface VoiceUi {
  supported: boolean;
  listening: boolean;
  /** Tekst na żywo / rozpoznany. */
  heard: string;
  /** Polecenie czekające na zatwierdzenie (żółty pasek). */
  pending: { cmd: VoiceCommand; value: unknown; label: string; preview: string; points: number } | null;
  error: string;
}

interface FocusSnapshot {
  route: string;
  key: string;
  nth: number;
  value: string;
  start: number | null;
  end: number | null;
}

/** Cechy pola, po których odnajdujemy je po przerysowaniu (bez polegania na samej kolejności w DOM). */
export function fieldKey(el: { tagName: string; getAttribute(n: string): string | null }): string {
  const attr = (n: string) => el.getAttribute(n) ?? "";
  return [el.tagName, attr("type"), attr("data-testid"), attr("data-param"), attr("aria-label"), attr("placeholder")].join("|");
}

export function parseRoute(hash: string): Route {
  const incoming = /^#\/?import=([A-Za-z0-9_-]+)/.exec(hash);
  if (incoming) return { name: "incoming", payload: incoming[1] };
  const parts = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (parts[0] === "new" && parts[1]) return { name: "setup", gameId: parts[1] };
  if (parts[0] === "play" && parts[1]) return { name: "play", matchId: parts[1] };
  if (parts[0] === "assist" && parts[1]) return { name: "assist", matchId: parts[1] };
  if (parts[0] === "guide" && parts[1]) return { name: "guide", matchId: parts[1] };
  if (parts[0] === "results" && parts[1]) return { name: "results", matchId: parts[1] };
  if (parts[0] === "game" && parts[1]) return { name: "manage", gameId: parts[1] };
  if (parts[0] === "ai" && parts[1] === "new") return { name: "import", baseId: null };
  if (parts[0] === "ai" && parts[1] === "patch" && parts[2]) return { name: "import", baseId: parts[2] };
  if (parts[0] === "review") return { name: "review" };
  if (parts[0] === "share" && parts[1]) return { name: "share", gameId: parts[1] };
  if (parts[0] === "import-data") return { name: "import-data" };
  if (parts[0] === "stats") return { name: "stats" };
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
  ui: Ui = { step: 0, sheet: null, buffer: "", round: 0, manualNote: "", tieOpen: false, setup: null, updateReady: false, offlineReady: false, ai: freshAi(), draft: null, reviewError: "", fieldErrors: {}, manage: null, toast: "", share: null, importer: null, stats: { filter: {}, data: null }, voice: { supported: false, listening: false, heard: "", pending: null, error: "" }, podium: null, flow: freshFlowUi(), guide: freshGuideUi() };
  /** Stan Asystenta bieżącej partii (wyliczony z listy zdarzeń). */
  flow: { state: FlowState; skipped: number[] } | null = null;
  /** Stan Przewodnika bieżącej partii (dopasowany do jej kroków). */
  guide: GuideState | null = null;
  /** Przyciski bieżącej karty Asystenta jako cele komend głosowych (wypełnia flowView). */
  flowVoiceTargets: VoiceAction[] = [];
  private stopListening: (() => void) | null = null;
  aiSettings: AiSettings = { ...DEFAULT_AI_SETTINGS };
  private aiAbort: AbortController | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> = Promise.resolve();
  private wakeLock: WakeLockSentinel | null = null;
  private waitingWorker: ServiceWorker | null = null;
  private replay: { gameId: string; selected: string[]; names: string[] } | null = null;

  private root: HTMLElement;
  private toastRoot: HTMLElement | null = null;
  private swReg: ServiceWorkerRegistration | null = null;
  private lastUpdateCheck = 0;
  private db: Db;
  settings: Settings;

  constructor(root: HTMLElement, db: Db, settings: Settings) {
    this.root = root;
    this.toastRoot = typeof document !== "undefined" ? document.getElementById("toast-root") : null;
    this.db = db;
    this.settings = settings;
  }

  inActiveMatch(): boolean {
    return (this.route.name === "play" || this.route.name === "assist" || this.route.name === "guide" || this.route.name === "results") && this.match?.status === "active";
  }

  // ---------- routing ----------

  private readonly gate = new RenderGate(() => this.draw());

  async navigate(): Promise<void> {
    await this.gate.during(() => this.navigateInner());
  }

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
      } else if (route.name === "share") {
        if (!(await this.prepareShare(route.gameId))) return;
      } else if (route.name === "incoming") {
        await this.loadFromPayload(route.payload, "link");
        location.replace("#/import-data"); // ładunek nie zostaje w historii przeglądarki
        return;
      } else if (route.name === "import-data") {
        this.ui.importer ??= { bundle: null, warnings: [], plan: [], source: "", error: "", linkInput: "" };
      } else if (route.name === "stats") {
        this.matches = await this.db.listMatches();
        this.ui.stats.data = computeStats(this.matches, this.ui.stats.filter);
      } else {
        const m = await this.db.getMatch(route.matchId);
        if (!m) {
          location.hash = "#/";
          return;
        }
        if (route.name === "assist" && !M.hasAssistant(m)) {
          location.replace(`#/play/${m.match_id}`);
          return;
        }
        if (route.name === "guide" && !M.hasGuide(m)) {
          location.replace(`#/play/${m.match_id}`);
          return;
        }
        if (prevMatch !== m.match_id) this.ui.step = 0;
        if (this.ui.flow.matchId !== m.match_id) this.ui.flow = freshFlowUi(m.match_id);
        if (this.ui.guide.matchId !== m.match_id) this.ui.guide = freshGuideUi(m.match_id);
        this.cancelVoice(false);
        this.clearPodium();
        this.match = m;
        this.flow = M.flowStateOf(m);
        this.guide = M.guideStateOf(m);
        if (route.name === "results") this.matches = await this.db.listMatches();
        this.recalc();
        this.ui.tieOpen = route.name === "results" && m.status === "active" && !!this.result?.needs_tie_breaker;
      }
    } catch (e) {
      this.fatal(e);
      return;
    }
    window.scrollTo(0, 0);
    this.render(); // wykona się raz, po zakończeniu nawigacji (RenderGate)
    this.syncWakeLock();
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
    this.gate.request();
  }

  private drawing = false;
  private redrawRequested = false;

  /**
   * Usunięcie pola z niezatwierdzonym tekstem odpala „change” w trakcie czyszczenia widoku;
   * jego obsługa może poprosić o kolejne rysowanie. Takie prośby czekają do końca bieżącego.
   */
  private draw(): void {
    if (this.drawing) {
      this.redrawRequested = true;
      return;
    }
    this.drawing = true;
    try {
      this.drawNow();
    } finally {
      this.drawing = false;
    }
    if (this.redrawRequested) {
      this.redrawRequested = false;
      this.draw();
    }
  }

  private drawNow(): void {
    const focus = this.captureFocus();
    // Przewodnik ma własny motyw (domyślnie jasny, jak na makiecie).
    document.documentElement.dataset.theme = this.route.name === "guide" ? this.settings.guide_theme : this.settings.theme;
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
      case "assist":
        if (!this.flow) return;
        view = flowView(this);
        break;
      case "guide":
        if (!this.guide) return;
        view = guideView(this);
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
      case "incoming":
        return;
      case "share":
        view = shareView(this);
        break;
      case "import-data":
        view = importDataView(this);
        break;
      case "stats":
        view = statsView(this);
        break;
    }
    this.root.appendChild(view);
    this.restoreFocus(focus);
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

  /**
   * Start partii. Ekran startu ma „🧭 Przewodnik krok po kroku” albo „Tylko policz punkty”;
   * tryb "assistant" (silnik flow) nie ma już przycisku i zostaje pod przyszły czytnik kart.
   */
  async startMatch(mode: M.StartMode = "score"): Promise<void> {
    const st = this.ui.setup!;
    const players = st.players.map((p) => ({ id: p.id, name: p.name.trim(), role: "human" as const }));
    let rec: M.MatchRecord;
    try {
      rec = M.createMatch(st.game, st.selected, st.patches, players, new Date(), { assistant: mode === "assistant", guide: mode === "guide" });
    } catch (e) {
      st.error = (e as Error).message;
      this.render();
      return;
    }
    await this.db.saveMatch(rec);
    await this.db.rememberPlayers(players.map((p) => p.name));
    location.hash = M.hasGuide(rec) ? `#/guide/${rec.match_id}` : M.hasAssistant(rec) ? `#/assist/${rec.match_id}` : `#/play/${rec.match_id}`;
  }

  // ---------- Przewodnik Krok po Kroku ----------

  /** Jedno polecenie Przewodnika: nowy stan, zapis od razu (IndexedDB), ostatni krok → Arkusz Punktów. */
  guideCommand(cmd: GC.GuideCommand, tab?: GC.GuideTab): void {
    const rec = this.match;
    if (!rec || rec.status !== "active" || !this.guide) return;
    const spec = rec.manifest_snapshot.guide!;
    const r = GC.applyGuideCommand(spec, this.guide, cmd);
    const ui = this.ui.guide;
    if (tab) ui.tab = tab;
    if (r.changed) {
      this.guide = r.state;
      this.update((m) => M.setGuideState(m, r.state));
      Object.assign(ui, { details: false, action: null, preview: null, olderOpen: false });
      this.stopGuideReading();
      window.scrollTo(0, 0);
    } else if (cmd.type === "undo") this.toast("Nie ma czego cofnąć.");
    if (r.toSheet) {
      void this.guideToSheet();
      return;
    }
    if (r.changed && this.settings.guide_auto_read) this.guideRead();
    this.render();
  }

  guideTab(tab: GC.GuideTab): void {
    this.ui.guide.tab = tab;
    window.scrollTo(0, 0);
    this.render();
  }

  /** Zakładka „Arkusz Punktów”: istniejący arkusz tej partii; „← Wróć do Przewodnika” wraca na kartę TERAZ. */
  async guideToSheet(): Promise<void> {
    const rec = this.match;
    if (!rec) return;
    this.stopGuideReading();
    await this.saving;
    this.ui.step = 0;
    this.ui.guide.tab = "guide";
    this.ui.guide.ai = null;
    location.hash = `#/play/${rec.match_id}`;
  }

  guideToggleDetails(): void {
    this.ui.guide.details = !this.ui.guide.details;
    this.render();
  }

  guideToggle(key: "olderOpen" | "upcomingOpen"): void {
    this.ui.guide[key] = !this.ui.guide[key];
    this.render();
  }

  guideAction(id: string | null): void {
    this.ui.guide.action = id;
    this.render();
  }

  guidePreview(stepId: string | null): void {
    this.ui.guide.preview = stepId;
    this.render();
  }

  private guideStepNow() {
    const spec = this.match!.manifest_snapshot.guide!;
    return resolveStep(currentStep(spec, this.guide!), this.guide!.roundCounter);
  }

  private stopGuideReading(): void {
    if (!this.ui.guide.reading) return;
    this.ui.guide.reading = false;
    stopSpeaking();
  }

  private guideSay(text: string): void {
    const ui = this.ui.guide;
    ui.reading = true;
    speak(text, () => {
      if (!ui.reading) return;
      ui.reading = false;
      this.render();
    });
    this.render();
  }

  /** 🔊 Lektor: tytuł, opis i przykład karty TERAZ; ponowne kliknięcie zatrzymuje czytanie. */
  guideRead(): void {
    if (!this.match || !this.guide) return;
    if (this.ui.guide.reading) {
      this.stopGuideReading();
      this.render();
      return;
    }
    this.guideSay(GC.stepSpeech(this.guideStepNow()));
  }

  async guideReset(): Promise<void> {
    if (!(await ask("Zacząć przewodnik od pierwszego kroku? Wpisy w Arkuszu Punktów zostają.", { title: "Reset przewodnika", okLabel: "Zacznij od nowa" }))) return;
    this.guideCommand({ type: "reset" }, "guide");
  }

  /** 🎤 Komenda głosowa Przewodnika (jedna fraza). */
  guideVoice(): void {
    const ui = this.ui.guide;
    if (ui.listening) {
      this.stopListening?.();
      return;
    }
    ui.listening = true;
    this.render();
    this.stopListening = listenOnce({
      interim: () => {},
      final: (alts) => this.handleGuideUtterance(alts),
      error: (msg) => this.toast(msg),
      end: () => {
        ui.listening = false;
        this.stopListening = null;
        this.render();
      },
    });
  }

  /** Wspólne dla mikrofonu i testów: pierwszy wariant rozpoznania, który jest komendą. */
  handleGuideUtterance(alternatives: string[]): void {
    if (!this.match || !this.guide) return;
    const spec = this.match.manifest_snapshot.guide!;
    const raw = currentStep(spec, this.guide);
    const step = this.guideStepNow();
    const ctx = { actions: step.actions ?? [], loop: GC.hasLoop(spec, raw) && !this.guide.finished };
    let reason = "Nie zrozumiałem.";
    for (const text of alternatives) {
      const c = parseGuideCommand(text, ctx);
      if (c.kind === "error") {
        reason = c.reason;
        continue;
      }
      const ui = this.ui.guide;
      switch (c.kind) {
        case "next":
          this.toast(`🎤 „${text}” → ${GC.doneButtons(spec, this.guide).find((b) => b.command.type === "complete")!.label}`);
          return this.guideCommand({ type: "complete" }, "guide");
        case "repeat":
          this.toast(`🎤 „${text}” → następna runda`);
          return this.guideCommand({ type: "repeat" }, "guide");
        case "undo":
          this.toast(`🎤 „${text}” → Cofnij`);
          return this.guideCommand({ type: "undo" }, "guide");
        case "read":
          this.toast(`🎤 „${text}” → czytam kartę`);
          this.stopGuideReading();
          return this.guideRead();
        case "details":
          this.toast(`🎤 „${text}” → Szczegóły / Dodatki`);
          ui.tab = "guide";
          ui.details = true;
          return this.render();
        case "sheet":
          this.toast(`🎤 „${text}” → Arkusz Punktów`);
          return void this.guideToSheet();
        case "action": {
          const a = ctx.actions.find((x) => x.id === c.actionId)!;
          this.toast(`🎤 „${text}” → ${a.title}`);
          ui.tab = "guide";
          ui.action = a.id;
          if (this.settings.guide_auto_read) this.guideSay(GC.actionSpeech(a));
          return this.render();
        }
      }
    }
    this.toast(`🎤 ${reason}`);
  }

  // ---------- 🤖 Zapytaj AI o zasadę ----------

  guideAiOpen(): void {
    this.ui.guide.ai = { question: "", file: null, busy: false, answer: "", error: "" };
    this.render();
  }

  guideAiClose(): void {
    this.aiAbort?.abort();
    this.ui.guide.ai = null;
    this.render();
  }

  guideAiFile(file: File | null): void {
    if (!this.ui.guide.ai) return;
    this.ui.guide.ai.file = file;
    this.render();
  }

  private guideAiPrompt(hasPhoto: boolean): string {
    const rec = this.match!;
    return GC.aiQuestionPrompt({ gameTitle: rec.game_title, patchTitles: rec.patch_titles, step: this.guideStepNow(), question: this.ui.guide.ai?.question ?? "", hasPhoto });
  }

  async guideAiCopy(): Promise<void> {
    await this.copyText(this.guideAiPrompt(false), "Skopiowano pytanie z kontekstem. Wklej je w dowolnym czacie AI.");
  }

  /** Klucz Gemini wpisuje się na ekranie „✨ Dodaj grę” w trybie Gemini. */
  guideAiKeySettings(): void {
    this.ui.guide.ai = null;
    this.ui.ai = freshAi("gemini");
  }

  /** BYOK Gemini: krótka odpowiedź tekstowa; zdjęcie karty skalowane przez <canvas> (media.ts). */
  async guideAiAsk(): Promise<void> {
    const ai = this.ui.guide.ai;
    if (!ai || ai.busy) return;
    if (!ai.question.trim()) {
      ai.error = "Wpisz albo podyktuj pytanie.";
      return this.render();
    }
    Object.assign(ai, { busy: true, error: "", answer: "" });
    this.render();
    this.aiAbort = new AbortController();
    try {
      const attachments = ai.file ? [await prepareAttachment(ai.file)] : [];
      const text = await this.provider().generate({ prompt: this.guideAiPrompt(attachments.length > 0), attachments, signal: this.aiAbort.signal, responseFormat: "text" });
      ai.answer = text.trim();
    } catch (e) {
      ai.error = e instanceof GeminiError && e.kind === "aborted" ? "" : (e as Error).message;
    } finally {
      ai.busy = false;
      this.aiAbort = null;
    }
    this.render();
  }

  guideAiAbort(): void {
    this.aiAbort?.abort();
  }

  guideAiSpeak(): void {
    const answer = this.ui.guide.ai?.answer;
    if (answer) this.guideSay(answer);
  }

  // ---------- Asystent Rozgrywki ----------

  /** Jedna szyna zdarzeń ekranu Asystenta: zapis od razu, odrzucone zdarzenie = komunikat. */
  flowEvent(event: FlowEvent): boolean {
    if (!this.match || this.match.status !== "active" || !this.flow) return false;
    const prev = this.flow.state;
    const { rec, result } = M.flowDispatch(this.match, event, prev);
    if (!result.ok) {
      this.toast(result.error.message);
      return false;
    }
    const spec = rec.manifest_snapshot.flow!;
    this.match = rec;
    this.flow = { state: result.state, skipped: this.flow.skipped };
    const ui = this.ui.flow;
    if (event.type === "PERFORM_ACTION" || event.type === "CARD_SCANNED") {
      const actionId = result.state.last_action?.actionId;
      ui.actionEvent = actionId && FC.opensActionCard(spec, actionId, this.settings.assistant_learning) ? rec.flow_state!.events.length - 1 : null;
    }
    if (event.type === "END_ROUND" || event.type === "FINISH_GAME") ui.actionEvent = null;
    FC.syncWizard(ui, result.state);
    if (this.settings.assistant_voice_out && event.type !== "UNDO") {
      const say = FC.announcement(spec, prev, result.state, rec.players, event);
      if (say) speak(say);
    }
    this.recalc();
    this.persist(rec);
    this.render();
    return true;
  }

  /** Zamknięcie rundy z karty kreatora (odpowiedź „koniec gry” i ewentualny 1. gracz następnej rundy). */
  closeRound(last: boolean, nextFirstPlayerId?: string): void {
    if (!this.match || !this.flow) return;
    const closing = this.ui.flow.closing;
    // W trybie ręcznym faza zostaje „playing”: karta zamykania znika razem z rundą.
    this.ui.flow.closing = false;
    if (!this.flowEvent(FC.endRoundEvent(last, nextFirstPlayerId))) {
      this.ui.flow.closing = closing;
      this.render();
    }
  }

  flowClosing(open: boolean): void {
    this.ui.flow.closing = open;
    if (this.flow) FC.syncWizard(this.ui.flow, this.flow.state);
    this.render();
  }

  closeActionCard(): void {
    this.ui.flow.actionEvent = null;
    this.render();
  }

  flowTab(tab: FC.FlowTab): void {
    this.ui.flow.tab = tab;
    window.scrollTo(0, 0);
    this.render();
  }

  flowSettings(open: boolean): void {
    this.ui.flow.settingsOpen = open;
    this.render();
  }

  /** „Zakończ grę teraz” z ustawień: gra przerwana przed ostatnią rundą. */
  async endGameNow(): Promise<void> {
    if (!(await ask("Zakończyć grę teraz i przejść do punktacji? Cofnij nadal zadziała z arkusza przez powrót do Asystenta.", { title: "Zakończ grę", okLabel: "Zakończ" }))) return;
    this.ui.flow.settingsOpen = false;
    await this.finishFlow();
  }

  /** Komenda głosowa: rozpoznana fraza → ten sam przycisk, który widać na karcie. */
  startFlowVoice(): void {
    const ui = this.ui.flow;
    if (ui.listening) {
      this.stopListening?.();
      return;
    }
    ui.listening = true;
    this.render();
    this.stopListening = listenOnce({
      interim: () => {},
      final: (alts) => this.handleFlowUtterance(alts),
      error: (msg) => this.toast(msg),
      end: () => {
        ui.listening = false;
        this.stopListening = null;
        this.render();
      },
    });
  }

  /** Wspólne dla mikrofonu i testów: pierwszy wariant rozpoznania, który pasuje do przycisku. */
  handleFlowUtterance(alternatives: string[]): void {
    const targets = this.flowVoiceTargets;
    let reason = "Nie zrozumiałem.";
    for (const text of alternatives) {
      const r = matchFlowCommand(text, targets.map((t) => t.target));
      if (r.kind === "undo") {
        this.toast(`🎤 „${text}” → Cofnij`);
        this.flowEvent({ type: "UNDO" });
        return;
      }
      if (r.kind === "target") {
        const t = targets[r.index];
        this.toast(`🎤 „${text}” → ${t.target.label}`);
        t.run();
        return;
      }
      reason = r.reason;
    }
    this.toast(`🎤 ${reason}`);
  }

  /** Koniec gry w Asystencie: wartości trafiają do arkusza, gdzie gracze dopisują resztę punktów. */
  async finishFlow(): Promise<void> {
    if (!this.flowEvent({ type: "FINISH_GAME" })) return;
    await this.flowToSheet(true);
  }

  /** „Arkusz punktów” w dowolnej chwili: wypełnia wiersze powiązane ze zmiennymi, Asystent czeka na powrót. */
  async flowToSheet(final = false): Promise<void> {
    const rec = this.match;
    if (!rec) return;
    if (rec.status === "active" && M.hasAssistant(rec)) {
      const next = M.applyFlowToScoreSheet(rec, this.flow?.state);
      this.match = next;
      this.persist(next);
    }
    await this.saving;
    this.ui.step = 0;
    // Powrót z arkusza („🧭 Wróć do Asystenta”) zawsze na zakładkę Teraz.
    this.ui.flow.tab = "now";
    this.ui.flow.settingsOpen = false;
    location.hash = `#/play/${rec.match_id}`;
    if (rec.status === "active") this.toast(final ? "Wartości z Asystenta są w arkuszu. Dopisz pozostałe punkty." : "Arkusz uzupełniony wartościami z Asystenta.");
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
    if (!this.match || !(await ask("Usunąć tę partię z historii? Tej operacji nie można cofnąć.", { title: "Usuń partię", okLabel: "Usuń", danger: true }))) return;
    await this.db.deleteMatch(this.match.match_id);
    location.hash = "#/";
  }

  async saveSettings(s: Settings): Promise<void> {
    this.settings = s;
    this.render();
    this.syncWakeLock();
    await this.db.saveSettings(s);
  }

  /** Komunikat w osobnym kontenerze (#toast-root): pojawienie się i zniknięcie nie przerysowuje widoku. */
  toast(msg: string): void {
    this.ui.toast = msg;
    this.drawToast();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.ui.toast = "";
      this.toastTimer = null;
      this.drawToast();
    }, 3500);
  }

  private drawToast(): void {
    const root = this.toastRoot;
    if (!root) return;
    clear(root);
    if (this.ui.toast) root.appendChild(h("div", { class: "toast", role: "status", "data-testid": "toast" }, this.ui.toast));
  }

  // ---------- ochrona pola tekstowego przed przerysowaniem ----------

  private textFieldFocused(): HTMLInputElement | HTMLTextAreaElement | null {
    const el = document.activeElement;
    if (!el || !this.root.contains(el)) return null;
    if (el instanceof HTMLTextAreaElement) return el;
    if (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "file", "range"].includes(el.type)) return el;
    return null;
  }

  /**
   * Odświeżenie wywołane zdarzeniem w tle (Service Worker, mowa), a nie działaniem gracza:
   * gdy gracz pisze w polu tekstowym, czeka do opuszczenia pola, żeby nie zamknąć klawiatury.
   */
  renderWhenIdle(): void {
    const field = this.textFieldFocused();
    if (!field) return this.render();
    if (this.idleRenderPending) return;
    this.idleRenderPending = true;
    field.addEventListener(
      "blur",
      () => {
        // Po zdarzeniu change (zatwierdzenie pola) i ewentualnym własnym odświeżeniu widoku.
        setTimeout(() => {
          this.idleRenderPending = false;
          this.renderWhenIdle();
        }, 0);
      },
      { once: true },
    );
  }

  private idleRenderPending = false;

  /**
   * Siatka bezpieczeństwa: gdy widok się przerysuje, a pole ma tę samą wartość co przed
   * przerysowaniem, wraca do niego fokus i kursor. Wartości nie nadpisujemy: jeśli aplikacja
   * celowo zmieniła pole (np. po zapisie klucza), wygrywa nowy stan. Pola haseł pomijamy.
   */
  private captureFocus(): FocusSnapshot | null {
    const el = this.textFieldFocused();
    if (!el || (el instanceof HTMLInputElement && el.type === "password")) return null;
    const key = fieldKey(el);
    const same = [...this.root.querySelectorAll<HTMLElement>("input, textarea")].filter((x) => fieldKey(x) === key);
    return { route: location.hash, key, nth: same.indexOf(el), value: el.value, start: el.selectionStart, end: el.selectionEnd };
  }

  private restoreFocus(f: FocusSnapshot | null): void {
    // Tylko ten sam ekran i to samo pole (po rodzaju, etykiecie i kolejności wśród identycznych pól).
    if (!f || f.nth < 0 || f.route !== location.hash) return;
    const el = [...this.root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].filter((x) => fieldKey(x) === f.key)[f.nth];
    if (!el || el.value !== f.value) return;
    el.focus({ preventScroll: true });
    try {
      if (f.start !== null && f.end !== null) el.setSelectionRange(f.start, f.end);
    } catch {
      // Pola typu number/email nie obsługują zaznaczenia.
    }
  }

  // ---------- pliki i schowek ----------

  downloadBlob(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: name, style: "display:none" });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  private downloadJson(value: unknown, name: string): void {
    this.downloadBlob(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }), name);
  }

  async copyText(text: string, okMsg: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast(okMsg);
    } catch {
      this.toast("Nie udało się skopiować. Zaznacz tekst i skopiuj ręcznie.");
    }
  }

  // ---------- Udostępnianie gry: link + QR + .json ----------

  private async prepareShare(gameId: string): Promise<boolean> {
    const game = await this.db.getGame(gameId);
    if (!game) {
      location.hash = "#/";
      return false;
    }
    const patches = await this.db.patchesFor(gameId);
    // Link i kod QR: tylko punktacja (krótko). Pełna gra z Asystentem Rozgrywki: plik .json.
    const payload = await packJson(gameBundle(game, patches, new Date(), { scoreOnly: true }));
    const link = `${location.origin}${location.pathname}#import=${payload}`;
    let qrSvg = "";
    let qrError = "";
    try {
      // Poziom M (15% odporności), a gdy się nie zmieści: L (7%).
      let qr;
      try {
        qr = encodeQr(link, { ecc: "M" });
      } catch (e) {
        if (!(e instanceof QrTooLongError)) throw e;
        qr = encodeQr(link, { ecc: "L" });
      }
      qrSvg = qrToSvg(qr, { title: `Kod QR: ${game.meta.title}` });
    } catch (e) {
      qrError = e instanceof QrTooLongError ? "Szablon jest za duży na jeden kod QR. Użyj linku albo pliku .json." : (e as Error).message;
    }
    this.ui.share = { game, patches, patchCount: patches.length, link, qrSvg, qrError, hasFlow: !!game.flow || !!game.guide || patches.some((p) => !!p.operations.flow || !!p.operations.guide) };
    return true;
  }

  downloadGameJson(): void {
    const st = this.ui.share;
    if (!st) return;
    const b = gameBundle(st.game, st.patches);
    this.downloadJson(b, bundleFileName(b));
  }

  async exportBackup(): Promise<void> {
    const [games, patches, matches, players, settings] = await Promise.all([
      this.db.listGames(),
      this.db.listAllPatches(),
      this.db.listMatches(),
      this.db.listPlayers(),
      this.db.exportSettings(),
    ]);
    const app = exportableSettings(settings).find((r) => r.key === "app")?.value as Record<string, unknown> | undefined;
    const b = backupBundle({ games, patches, matches: matches as unknown as MatchLike[], players, settings: app ?? {} });
    this.downloadJson(b, bundleFileName(b));
    this.toast(`Kopia zapasowa: ${games.length} gier, ${matches.length} partii. Bez klucza API.`);
  }

  // ---------- Import ze scalaniem ----------

  private async existing() {
    const [games, patches, matches, players] = await Promise.all([this.db.listGames(), this.db.listAllPatches(), this.db.listMatches(), this.db.listPlayers()]);
    return { games, patches, matches: matches as unknown as MatchLike[], players };
  }

  private async loadBundle(raw: unknown, source: string): Promise<void> {
    const linkInput = this.ui.importer?.linkInput ?? "";
    try {
      const { bundle, warnings } = parseBundle(raw);
      if (!bundle.games.length && !bundle.patches.length && !(bundle.matches ?? []).length) throw new Error("Plik nie zawiera gier ani partii.");
      const plan = planMerge(bundle, await this.existing());
      this.ui.importer = { bundle, warnings, plan, source, error: "", linkInput };
    } catch (e) {
      this.ui.importer = { bundle: null, warnings: [], plan: [], source, error: (e as Error).message, linkInput };
    }
  }

  private async loadFromPayload(payload: string, source: string): Promise<void> {
    try {
      await this.loadBundle(await unpackJson(payload), source);
    } catch (e) {
      this.ui.importer = { bundle: null, warnings: [], plan: [], source, error: (e as Error).message, linkInput: this.ui.importer?.linkInput ?? "" };
    }
  }

  async importFile(file: File | undefined): Promise<void> {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      this.ui.importer = { bundle: null, warnings: [], plan: [], source: file.name, error: "Plik jest za duży (limit 20 MB).", linkInput: "" };
      return this.render();
    }
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      this.ui.importer = { bundle: null, warnings: [], plan: [], source: file.name, error: "Plik nie jest poprawnym JSON-em.", linkInput: "" };
      return this.render();
    }
    await this.loadBundle(raw, `plik ${file.name}`);
    if (location.hash !== "#/import-data") location.hash = "#/import-data";
    else this.render();
  }

  setImportLink(v: string): void {
    this.ui.importer ??= { bundle: null, warnings: [], plan: [], source: "", error: "", linkInput: "" };
    this.ui.importer.linkInput = v;
  }

  async importFromLinkInput(): Promise<void> {
    const payload = extractImportPayload(this.ui.importer?.linkInput ?? "");
    if (!payload) {
      this.ui.importer = { ...(this.ui.importer ?? { bundle: null, warnings: [], plan: [], source: "", linkInput: "" }), error: "To nie wygląda na link do importu (brak #import=…)." };
      return this.render();
    }
    await this.loadFromPayload(payload, "wklejony link");
    this.render();
  }

  setMergeDecision(kind: ItemKind, id: string, d: Decision): void {
    if (!this.ui.importer) return;
    this.ui.importer.plan = setDecision(this.ui.importer.plan, kind, id, d);
    this.render();
  }

  setAllConflicts(d: Decision): void {
    if (!this.ui.importer) return;
    this.ui.importer.plan = setAllConflicts(this.ui.importer.plan, d);
    this.render();
  }

  cancelImport(): void {
    this.ui.importer = null;
    location.hash = "#/";
  }

  async runImport(): Promise<void> {
    const st = this.ui.importer;
    if (!st?.bundle) return;
    const res = applyMerge(st.bundle, st.plan, await this.existing());
    await this.db.importMerged({ ...res, matches: res.matches as unknown as M.MatchRecord[] });
    if (st.bundle.settings && Object.keys(st.bundle.settings).length && st.bundle.kind === "backup") {
      await this.saveSettings({ ...this.settings, ...(st.bundle.settings as Partial<Settings>) });
    }
    const { added, overwritten, skipped } = res.summary;
    this.ui.importer = null;
    this.toast(`Zaimportowano: ${added} nowych, ${overwritten} nadpisanych, ${skipped} pominiętych.${res.orphans.length ? ` Bez gry bazowej: ${res.orphans.join(", ")}.` : ""}`);
    const single = res.games.length === 1 && st.bundle.kind === "game" ? res.games[0].meta.game_id : null;
    location.hash = single ? `#/game/${encodeURIComponent(single)}` : "#/";
  }

  // ---------- Statystyki ----------

  setStatsFilter(f: StatsFilter): void {
    this.ui.stats.filter = f;
    this.ui.stats.data = computeStats(this.matches, f);
    this.render();
  }

  // ---------- Karta podium ----------

  clearPodium(): void {
    if (this.ui.podium) URL.revokeObjectURL(this.ui.podium.url);
    this.ui.podium = null;
  }

  async openPodium(): Promise<void> {
    if (!this.match || !this.result) return;
    const canvas = document.createElement("canvas");
    drawPodium(canvas, podiumModel(this.match, this.result));
    const blob = await canvasToPng(canvas);
    this.clearPodium();
    this.ui.podium = { url: URL.createObjectURL(blob), blob, name: podiumFileName(this.match) };
    this.render();
  }

  async sharePodium(): Promise<void> {
    const p = this.ui.podium;
    if (!p) return;
    const file = new File([p.blob], p.name, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: this.match?.game_title });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    this.downloadBlob(p.blob, p.name);
  }

  // ---------- Dyktowanie ----------

  private voiceContext() {
    const rec = this.match!;
    const rows = rec.manifest_snapshot.rows;
    let currentRowId: string | undefined;
    let currentPlayerId: string | undefined;
    if (this.ui.sheet) {
      currentRowId = this.ui.sheet.rowId;
      currentPlayerId = this.ui.sheet.pid;
    } else if (this.settings.view_mode === "step") {
      currentRowId = rows[this.ui.step]?.id;
    }
    return { players: rec.players, rows: rows.map((r) => ({ id: r.id, label: r.label })), currentRowId, currentPlayerId };
  }

  startVoice(): void {
    const v = this.ui.voice;
    if (v.listening) {
      this.stopListening?.();
      return;
    }
    Object.assign(v, { listening: true, heard: "", pending: null, error: "" });
    this.render();
    this.stopListening = listenOnce({
      interim: (t) => {
        v.heard = t;
        const live = document.querySelector("[data-voice-live]");
        if (live) live.textContent = t;
        else this.renderWhenIdle();
      },
      final: (alts) => this.handleUtterance(alts),
      error: (msg) => {
        v.error = msg;
        this.render();
      },
      end: () => {
        v.listening = false;
        this.stopListening = null;
        this.render();
      },
    });
  }

  /** Wspólne dla mowy i testów: wybiera pierwszy wariant, który da się zrozumieć. */
  handleUtterance(alternatives: string[]): void {
    const v = this.ui.voice;
    const rec = this.match;
    if (!rec || rec.status !== "active") return;
    v.heard = alternatives[0] ?? "";
    let reason = "Nie zrozumiałem.";
    for (const text of alternatives) {
      const r = parseVoice(text, this.voiceContext());
      if (!r.ok) {
        reason = r.reason;
        continue;
      }
      const row = rec.manifest_snapshot.rows.find((x) => x.id === r.cmd.rowId)!;
      const a = applyVoice(row, M.getInput(rec, r.cmd.playerId, row.id), r.cmd.value);
      if (!a.ok) {
        reason = a.reason;
        continue;
      }
      const trial = M.calculate(M.setInput(rec, r.cmd.playerId, row.id, a.value));
      const player = rec.players.find((p) => p.id === r.cmd.playerId)!;
      v.heard = text;
      v.pending = { cmd: r.cmd, value: a.value, label: `${player.name} · ${row.label}`, preview: a.preview, points: trial.breakdown[player.id][row.id] };
      v.error = "";
      this.render();
      return;
    }
    v.pending = null;
    v.error = reason;
    this.render();
  }

  confirmVoice(): void {
    const p = this.ui.voice.pending;
    if (!p) return;
    this.ui.voice.pending = null;
    this.ui.voice.heard = "";
    this.update((r) => M.setInput(r, p.cmd.playerId, p.cmd.rowId, p.value));
    if (this.ui.sheet?.rowId === p.cmd.rowId && this.ui.sheet.pid === p.cmd.playerId) this.ui.buffer = initialBuffer(this.match!.manifest_snapshot.rows.find((x) => x.id === p.cmd.rowId)!, p.value);
    this.toast(`Zapisano: ${p.label}`);
  }

  cancelVoice(render = true): void {
    this.stopListening?.();
    Object.assign(this.ui.voice, { pending: null, heard: "", error: "" });
    if (render) this.render();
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
    if (!(await ask(msg, restore ? { title: "Przywróć oryginał", okLabel: "Przywróć" } : { title: "Usuń grę", okLabel: "Usuń", danger: true }))) return;
    const r = await this.db.deleteGame(id);
    if (r === "restored") {
      this.toast("Przywrócono oryginał.");
      await this.navigate();
    } else {
      this.toast("Usunięto grę.");
      location.hash = "#/";
    }
  }

  async deletePatch(id: string, restore: boolean): Promise<void> {
    const ok = restore
      ? await ask("Przywrócić oryginalną nakładkę z pakietu?", { title: "Przywróć oryginał", okLabel: "Przywróć" })
      : await ask("Usunąć tę nakładkę?", { title: "Usuń nakładkę", okLabel: "Usuń", danger: true });
    if (!ok) return;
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
    // Najpierw czyścimy wpisany tekst, potem odświeżamy: pole pokaże zamaskowany klucz („••••1234”).
    this.ui.ai.keyInput = "";
    await this.saveAiSettings({ ...this.aiSettings, gemini_api_key: key });
    this.toast("Klucz zapisany na tym urządzeniu.");
  }

  async forgetApiKey(): Promise<void> {
    if (!(await ask("Usunąć klucz API z tego urządzenia?", { title: "Klucz API", okLabel: "Usuń", danger: true }))) return;
    await this.saveAiSettings({ ...this.aiSettings, gemini_api_key: "" });
    this.toast("Klucz usunięty.");
  }

  private provider(): GeminiProvider {
    return new GeminiProvider({ apiKey: this.aiSettings.gemini_api_key, model: this.aiSettings.gemini_model, economy: this.aiSettings.economy_mode });
  }

  async checkGemini(): Promise<void> {
    try {
      this.ui.ai.models = await this.provider().listModels();
      this.render();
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
    if (!(await ask("Odrzucić zmiany?", { title: "Odrzuć szkic", okLabel: "Odrzuć", danger: true }))) return;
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
      if (!d.editing_id && (await this.db.hasGame(gameId)) && !(await ask(`Gra „${gameId}” jest już w bibliotece. Zastąpić ją?`, { title: "Zastąp grę", okLabel: "Zastąp" }))) return;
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
      if (!d.editing_id && (await this.db.hasPatch(fin.patch.patch_id)) && !(await ask(`Nakładka „${fin.patch.patch_id}” już istnieje. Zastąpić ją?`, { title: "Zastąp nakładkę", okLabel: "Zastąp" }))) return;
      await this.db.savePatch(fin.patch);
    }
    this.ui.draft = null;
    await this.db.saveDraft(null);
    this.toast(notes.length ? `Zapisano. Uwaga, nakładki wymagają poprawy: ${notes.join("; ")}` : "Zapisano w bibliotece.");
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
      this.swReg = reg;
      await navigator.serviceWorker.ready;
      this.ui.offlineReady = true;
      const markWaiting = (w: ServiceWorker | null) => {
        if (!w || !navigator.serviceWorker.controller) return;
        this.waitingWorker = w;
        this.ui.updateReady = true;
        this.renderWhenIdle();
      };
      const track = (w: ServiceWorker | null) =>
        w?.addEventListener("statechange", () => w.state === "installed" && markWaiting(w));
      markWaiting(reg.waiting);
      track(reg.installing);
      reg.addEventListener("updatefound", () => track(reg.installing));
      this.lastUpdateCheck = Date.now();
      this.renderWhenIdle();
    } catch (e) {
      console.warn("Service Worker niedostępny", e);
    }
  }

  /**
   * Zainstalowana PWA potrafi wisieć w pamięci przez dni: po powrocie do aplikacji (poza partią)
   * sprawdzamy w tle nową wersję, najwyżej raz na 15 minut.
   */
  checkForUpdate(now = Date.now()): void {
    if (!this.swReg || document.visibilityState !== "visible" || this.inActiveMatch() || this.ui.updateReady) return;
    if (now - this.lastUpdateCheck < 15 * 60 * 1000) return;
    this.lastUpdateCheck = now;
    this.swReg.update().catch(() => {
      // Brak sieci: spróbujemy przy następnym powrocie.
    });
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
  app.ui.voice.supported = speechSupported();
  (globalThis as any).__app = app;
  window.addEventListener("hashchange", () => app.navigate());
  document.addEventListener("visibilitychange", () => {
    app.syncWakeLock();
    app.checkForUpdate();
  });
  await app.navigate();
  app.registerServiceWorker();
}

if (typeof document !== "undefined") boot();
