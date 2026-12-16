import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RenderGate } from "../src/app/renderGate.ts";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("RenderGate: spóźnione odświeżenie w trakcie przełączania ekranu", () => {
  it("poza nawigacją rysuje od razu", () => {
    let n = 0;
    const g = new RenderGate(() => n++);
    g.request();
    g.request();
    assert.equal(n, 2);
  });

  it("odświeżenie z Service Workera w połowie nawigacji jest odkładane i rysuje stan końcowy", async () => {
    const state = { route: "home", inputValue: "" };
    const frames: string[] = [];
    const g = new RenderGate(() => frames.push(`${state.route}:${state.inputValue}`));
    const nav = g.during(async () => {
      await tick(); // odczyt z IndexedDB
      g.request(); // „offline gotowy” z Service Workera przychodzi w tym momencie
      await tick(); // kolejny odczyt
      state.route = "import";
    });
    assert.equal(g.busy, true);
    await nav;
    assert.deepEqual(frames, ["import:"], "jedno rysowanie, już po zmianie ekranu");
    state.inputValue = "Splendor"; // gracz pisze po wyrenderowaniu
    g.request();
    assert.deepEqual(frames, ["import:", "import:Splendor"]);
  });

  it("wiele próśb w trakcie daje jedno rysowanie; zagnieżdżone nawigacje rysują po ostatniej", async () => {
    let n = 0;
    const g = new RenderGate(() => n++);
    await g.during(async () => {
      g.request();
      g.request();
      await g.during(async () => {
        await tick();
        g.request();
      });
      assert.equal(n, 0, "zewnętrzna nawigacja jeszcze trwa");
    });
    assert.equal(n, 1);
  });

  it("błąd w nawigacji zwalnia bramkę i wykonuje zaległe rysowanie", async () => {
    let n = 0;
    const g = new RenderGate(() => n++);
    await assert.rejects(
      g.during(async () => {
        g.request();
        throw new Error("IndexedDB niedostępne");
      }),
    );
    assert.equal(g.busy, false);
    assert.equal(n, 1);
    g.request();
    assert.equal(n, 2);
  });

  it("bez próśb w trakcie nic nie rysuje", async () => {
    let n = 0;
    const g = new RenderGate(() => n++);
    await g.during(async () => tick());
    assert.equal(n, 0);
  });
});
