import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installFakeIndexedDB, TransactionInactiveError } from "./fake-idb.ts";
import { Db, STARTER_PACK_VERSION } from "../src/app/db.ts";
import * as M from "../src/app/match.ts";
import * as T from "../src/games/templates.ts";

const req = <T>(r: any): Promise<T> => new Promise((res) => (r.onsuccess = () => res(r.result)));

describe("IndexedDB w restrykcyjnym trybie (starszy WebKit)", () => {
  beforeEach(() => installFakeIndexedDB());

  it("atrapa odtwarza błąd: await w pętli wewnątrz transakcji readwrite", async () => {
    const db: any = await req((globalThis as any).indexedDB.open("x", 1));
    db.createObjectStore("s", { keyPath: "id" });
    const tx = db.transaction(["s"], "readwrite");
    const store = tx.objectStore("s");
    await assert.rejects(async () => {
      for (const id of ["a", "b"]) {
        await req(store.get(id)); // dawny wzorzec z Db.seed()
        store.put({ id });
      }
    }, TransactionInactiveError);
  });

  it("pierwsze uruchomienie wgrywa pakiet startowy bez błędu", async () => {
    const db = await Db.open();
    assert.equal((await db.listGames()).length, T.STARTER_GAMES.length);
    assert.equal((await db.listAllPatches()).length, T.STARTER_PATCHES.length);
    assert.equal((await db.getSettings()).starter_pack_version, STARTER_PACK_VERSION);
  });

  it("aktualizacja pakietu nie nadpisuje gier i nakładek zmienionych przez gracza", async () => {
    const fake = installFakeIndexedDB();
    let db = await Db.open();
    await db.saveGame({ ...T.azul, meta: { ...T.azul.meta, title: "Azul (domowe)" } });
    await db.savePatch({ ...T.wingspanOceania, title: "Oceania (moja)" });
    // Udajemy starą wersję pakietu i starter, który zmienił się w nowej wersji aplikacji.
    await db.saveSettings({ ...(await db.getSettings()), starter_pack_version: 1 });
    const stale = fake.dbs.get("kalkulator-punktow")!.stores.get("manifests")!;
    stale.data.set("cascadia", { id: "cascadia", origin: "starter", manifest: { ...T.cascadia, meta: { ...T.cascadia.meta, title: "STARA" } } });
    db = await Db.open();
    assert.equal((await db.getGame("azul"))!.meta.title, "Azul (domowe)");
    assert.equal((await db.getPatch("wingspan-exp-oceania"))!.title, "Oceania (moja)");
    assert.equal((await db.getGame("cascadia"))!.meta.title, "Kaskadia", "starter z pakietu odświeżony");
    assert.equal((await db.getSettings()).starter_pack_version, STARTER_PACK_VERSION);
  });

  it("pozostałe zapisy też działają w trybie restrykcyjnym (scalanie, gracze, usuwanie, szkic)", async () => {
    const db = await Db.open();
    const match = M.finishMatch(M.createMatch(T.azul, [], [], [{ id: "p0", name: "Ala" }, { id: "p1", name: "Bob" }]));
    await db.importMerged({ games: [{ ...T.azul, meta: { ...T.azul.meta, game_id: "azul-2", title: "Azul 2" } }], patches: [], matches: [match], players: [{ id: "x", name: "Cyd", last_used: "" }] });
    await db.rememberPlayers(["Ala", "cyd"]);
    assert.deepEqual((await db.listPlayers()).map((p) => p.name).sort(), ["Ala", "cyd"]);
    assert.equal((await db.listMatches()).length, 1);
    assert.equal(await db.deleteGame("azul-2"), "deleted");
    assert.equal(await db.hasGame("azul-2"), false);
    assert.equal(await db.deleteGame("azul"), "restored");
    await db.saveDraft(null);
    assert.equal(await db.getDraft(), null);
  });
});

describe("statyczna kontrola db.ts", () => {
  it("żadna transakcja readwrite nie czeka na await przed zakończeniem (done)", () => {
    const src = readFileSync(new URL("../src/app/db.ts", import.meta.url), "utf8");
    const bad: number[] = [];
    let inTx = false;
    src.split("\n").forEach((line, i) => {
      if (/transaction\([^)]*"readwrite"\)/.test(line)) inTx = true;
      if (inTx && /await done\(tx\)/.test(line)) inTx = false;
      else if (inTx && /\bawait\b/.test(line)) bad.push(i + 1);
    });
    assert.deepEqual(bad, [], `await wewnątrz transakcji readwrite w liniach: ${bad.join(", ")}`);
  });
});

describe("IndexedDB: partia z Asystentem Rozgrywki", () => {
  it("zapis i odczyt flow_state (lista zdarzeń) w trybie restrykcyjnym; stan odtwarza się identycznie", async () => {
    installFakeIndexedDB();
    const db = await Db.open();
    const game = (await db.getGame("azul"))!;
    assert.ok(game.flow, "pakiet startowy v4 zawiera Asystenta dla Azula");
    let rec = M.createMatch(game, [], [], [{ id: "p0", name: "Ala" }, { id: "p1", name: "Bob" }], new Date(), { assistant: true });
    for (const e of [{ type: "COMPLETE_SETUP", firstPlayerId: "p1" }, { type: "PERFORM_ACTION", actionId: "wez_kafelki" }, { type: "ADJUST_VAR", varId: "podloga", delta: 1, playerId: "p1" }] as const) {
      rec = M.flowDispatch(rec, e).rec;
    }
    await db.saveMatch(rec);
    const back = (await db.getMatch(rec.match_id))!;
    assert.deepEqual(back.flow_state, rec.flow_state);
    assert.deepEqual(M.flowStateOf(back)!.state, M.flowStateOf(rec)!.state);
    assert.equal(M.flowStateOf(back)!.state.player_vars.p1.podloga, 1);
  });
});
