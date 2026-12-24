// Test NFC: czytnik (atrapa NDEFReader), komunikaty błędów i dziennik odczytów.
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { emptyLog, logFailure, logRead, nfcProblem, nfcReport, nfcSupported, scanNfc, totalReads, unsupportedHint } from "../src/app/nfc.ts";
import type { NfcProblem, NfcRead } from "../src/app/nfc.ts";
import { parseRoute } from "../src/app/main.ts";

const g = globalThis as { NDEFReader?: unknown };
const tick = () => new Promise((r) => setImmediate(r));

class FakeReader {
  static last: FakeReader;
  /** Nazwa błędu, którym scan() ma się skończyć. */
  static fail = "";
  onreading: ((e: unknown) => void) | null = null;
  onreadingerror: (() => void) | null = null;
  signal!: AbortSignal;
  constructor() {
    FakeReader.last = this;
  }
  async scan({ signal }: { signal: AbortSignal }): Promise<void> {
    this.signal = signal;
    if (FakeReader.fail) throw new DOMException("atrapa", FakeReader.fail);
  }
  tag(serialNumber: string, records: unknown[] = []): void {
    this.onreading?.({ serialNumber, message: { records } });
  }
}

function start() {
  const got: { ready: number; reads: NfcRead[]; failed: number; problems: NfcProblem[] } = { ready: 0, reads: [], failed: 0, problems: [] };
  const stop = scanNfc({
    ready: () => got.ready++,
    read: (r) => got.reads.push(r),
    failed: () => got.failed++,
    error: (p) => got.problems.push(p),
  });
  return { got, stop, reader: FakeReader.last };
}

describe("czytnik NFC", () => {
  beforeEach(() => {
    g.NDEFReader = FakeReader;
    FakeReader.fail = "";
    mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  });
  afterEach(() => {
    delete g.NDEFReader;
    mock.timers.reset();
  });

  it("po zgodzie zgłasza gotowość i podaje numer oraz to, czy naklejka jest pusta", async () => {
    const { got, reader } = start();
    await tick();
    assert.equal(got.ready, 1);
    reader.tag("04:a1");
    reader.tag("04:b2", [{}]);
    assert.deepEqual(got.reads, [{ serial: "04:a1", empty: true }, { serial: "04:b2", empty: false }]);
  });

  it("migotanie na skraju zasięgu to jedno przyłożenie, ponowne przyłożenie po chwili to drugie", async () => {
    const { got, reader } = start();
    await tick();
    for (let i = 0; i < 5; i++) {
      reader.tag("04:a1");
      mock.timers.tick(900); // razem dłużej niż sekunda, ale bez sekundy przerwy
    }
    assert.equal(got.reads.length, 1);
    mock.timers.tick(200);
    reader.tag("04:a1");
    assert.equal(got.reads.length, 2);
    reader.tag("04:b2");
    reader.tag("04:a1");
    assert.equal(got.reads.length, 4, "inna naklejka liczy się od razu");
  });

  it("nieczytelna karta to jeden nieudany odczyt, a nie seria", async () => {
    const { got, reader } = start();
    await tick();
    reader.onreadingerror!();
    mock.timers.tick(200);
    reader.onreadingerror!();
    assert.equal(got.failed, 1);
  });

  it("brak zgody, wyłączone NFC, brak czytnika i nieznany błąd mają własne komunikaty", async () => {
    for (const [code, title] of [
      ["NotAllowedError", /zgody/],
      ["NotReadableError", /wyłączone/],
      ["NotSupportedError", /Nie widzę czytnika/],
      ["CosNowegoError", /Nie udało się/],
    ] as const) {
      FakeReader.fail = code;
      const { got } = start();
      await tick();
      assert.equal(got.ready, 0, code);
      assert.equal(got.problems.length, 1, code);
      assert.match(got.problems[0].title, title);
      assert.equal(got.problems[0].code, code);
    }
  });

  it("po wyłączeniu nic już nie zgłasza, także spóźnionej zgody albo odmowy", async () => {
    const ok = start();
    ok.stop();
    await tick();
    ok.reader.tag("04:a1");
    assert.equal(ok.reader.signal.aborted, true);
    assert.deepEqual(ok.got, { ready: 0, reads: [], failed: 0, problems: [] });
    FakeReader.fail = "AbortError";
    const denied = start();
    denied.stop();
    await tick();
    assert.deepEqual(denied.got.problems, []);
  });

  it("bez Web NFC: brak wsparcia i podpowiedź zależna od urządzenia", () => {
    assert.equal(nfcSupported(), true);
    delete g.NDEFReader;
    assert.equal(nfcSupported(), false);
    assert.deepEqual(start().got, { ready: 0, reads: [], failed: 0, problems: [nfcProblem("NotSupportedError")] });
    assert.match(unsupportedHint("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1"), /^iPhone/);
    assert.match(unsupportedHint("Mozilla/5.0 (Android 16; Mobile; rv:146.0) Firefox/146.0"), /w Chrome na tym samym telefonie/);
    assert.match(unsupportedHint("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0"), /na telefonie z Androidem/);
  });
});

describe("dziennik testu NFC", () => {
  it("nowa naklejka dostaje kolejny numer, znana zachowuje swój", () => {
    let log = emptyLog();
    log = logRead(log, { serial: "04:a1", empty: true });
    log = logRead(log, { serial: "04:b2", empty: true });
    assert.deepEqual(log.last, { kind: "new", index: 1 });
    log = logRead(log, { serial: "04:a1", empty: true });
    assert.deepEqual(log.last, { kind: "known", index: 0 });
    assert.deepEqual(log.tags.map((t) => [t.serial, t.reads]), [["04:a1", 2], ["04:b2", 1]]);
    assert.equal(totalReads(log), 3);
  });

  it("odczyt bez numeru i nieudany odczyt nie tworzą naklejki", () => {
    let log = logRead(emptyLog(), { serial: "", empty: true });
    assert.deepEqual(log.last, { kind: "unnumbered" });
    log = logFailure(log);
    assert.deepEqual(log.last, { kind: "failed" });
    assert.deepEqual([log.tags.length, log.unnumbered, log.failed], [0, 1, 1]);
  });

  it("wynik do skopiowania zawiera liczby, numery naklejek i przeglądarkę", () => {
    let log = logRead(emptyLog(), { serial: "04:a1", empty: true });
    log = logRead(log, { serial: "04:b2", empty: false });
    log = logFailure(logRead(log, { serial: "04:a1", empty: true }));
    const lines = nfcReport(log, "Chrome/143", new Date(2026, 11, 24, 12, 30)).split("\n");
    assert.match(lines[0], /^Test NFC, 24\.12\.2026/);
    assert.deepEqual(lines.slice(1), ["Różne naklejki: 2 (puste: 1)", "Odczyty: 3, nieudane: 1, bez numeru: 0", "1. 04:a1 ×2", "2. 04:b2 ×1", "Przeglądarka: Chrome/143"]);
  });

  it("adres ekranu", () => {
    assert.deepEqual(parseRoute("#/nfc"), { name: "nfc" });
  });
});
