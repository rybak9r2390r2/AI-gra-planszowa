import type { GameManifest, MatchResult, RulePatch } from "../engine/index.ts";
import { Db } from "./db.ts";
import type { PlayerRecord, Settings } from "./db.ts";
import { initialBuffer } from "./controls.ts";
import { clear, h } from "./dom.ts";
import * as M from "./match.ts";
import { homeView, playView, resultsView, setupView } from "./views.ts";

type Route =
  | { name: "home" }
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
}

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (parts[0] === "new" && parts[1]) return { name: "setup", gameId: parts[1] };
  if (parts[0] === "play" && parts[1]) return { name: "play", matchId: parts[1] };
  if (parts[0] === "results" && parts[1]) return { name: "results", matchId: parts[1] };
  return { name: "home" };
}

export class App {
  route: Route = { name: "home" };
  games: GameManifest[] = [];
  matches: M.MatchRecord[] = [];
  knownPlayers: PlayerRecord[] = [];
  match: M.MatchRecord | null = null;
  result: MatchResult | null = null;
  ui: Ui = { step: 0, sheet: null, buffer: "", round: 0, manualNote: "", tieOpen: false, setup: null, updateReady: false, offlineReady: false };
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

  async navigate(): Promise<void> {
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
    this.render();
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
    }
    this.root.appendChild(view);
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
  (globalThis as any).__app = app;
  window.addEventListener("hashchange", () => app.navigate());
  document.addEventListener("visibilitychange", () => app.syncWakeLock());
  await app.navigate();
  app.registerServiceWorker();
}

if (typeof document !== "undefined") boot();
