// Etap 2.5: komendy głosowe Asystenta dopasowywane do przycisków bieżącej karty.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchFlowCommand, normalize, similar } from "../src/app/flowVoice.ts";
import type { VoiceTarget } from "../src/app/flowVoice.ts";

const wingspan: VoiceTarget[] = [{ label: "Zagraj ptaka" }, { label: "Zdobądź pożywienie" }, { label: "Złóż jaja" }, { label: "Dobierz karty" }];
const quick: VoiceTarget[] = [
  { label: "−1 jajo (koszt)" },
  { label: "+1 nektar (Las)" },
  { label: "+1 nektar (Łąka)" },
  { label: "+1 nektar (Mokradła)" },
  { label: "Następny gracz: Bob →", primary: true, aliases: ["nastepny gracz", "koniec tury"] },
];
const pick = (text: string, targets: VoiceTarget[]) => {
  const r = matchFlowCommand(text, targets);
  return r.kind === "target" ? targets[r.index].label : r.kind;
};

describe("flowVoice", () => {
  it("normalizacja i porównanie słów bez polskich znaków i końcówek", () => {
    assert.equal(normalize("  Złóż JAJA!  "), "zloz jaja");
    assert.ok(similar("ptak", "ptaka"));
    assert.ok(similar("jaja", "jajo"));
    assert.ok(similar("podloga", "podloge"));
    assert.ok(similar("ani", "ania"));
    assert.ok(!similar("las", "laka"));
    assert.ok(!similar("tury", "rundy"));
  });

  it("akcje: pełna nazwa, jedno słowo, odmiana", () => {
    assert.equal(pick("zagraj ptaka", wingspan), "Zagraj ptaka");
    assert.equal(pick("ptak", wingspan), "Zagraj ptaka");
    assert.equal(pick("jaja", wingspan), "Złóż jaja");
    assert.equal(pick("złożę jaja proszę", wingspan), "Złóż jaja");
    assert.equal(pick("karty", wingspan), "Dobierz karty");
    assert.equal(pick("pożywienie", wingspan), "Zdobądź pożywienie");
  });

  it("szybkie przyciski: rozróżnia siedliska, nawigacja trafia w główny przycisk", () => {
    assert.equal(pick("nektar las", quick), "+1 nektar (Las)");
    assert.equal(pick("nektar łąka", quick), "+1 nektar (Łąka)");
    assert.equal(pick("dalej", quick), "Następny gracz: Bob →");
    assert.equal(pick("następny", quick), "Następny gracz: Bob →");
    assert.equal(pick("koniec tury", quick), "Następny gracz: Bob →");
    const r = matchFlowCommand("nektar", quick);
    assert.equal(r.kind, "error", "samo „nektar” pasuje do 3 przycisków");
    if (r.kind === "error") assert.match(r.reason, /Niejednoznaczne/);
  });

  it("cofnij, tak/nie, imiona, brak dopasowania", () => {
    assert.equal(matchFlowCommand("cofnij to", wingspan).kind, "undo");
    const answers: VoiceTarget[] = [{ label: "Nie, kolejna runda →", aliases: ["nie"] }, { label: "Tak, koniec gry 🏁", aliases: ["tak"] }];
    assert.equal(pick("tak", answers), "Tak, koniec gry 🏁");
    assert.equal(pick("nie", answers), "Nie, kolejna runda →");
    const names: VoiceTarget[] = [{ label: "Ania" }, { label: "Bob" }, { label: "🎲 Losuj", aliases: ["losuj"] }];
    assert.equal(pick("Ania zaczyna", names), "Ania");
    assert.equal(pick("losuj", names), "🎲 Losuj");
    assert.equal(pick("koniec tury", [{ label: "⏹ Koniec rundy" }]), "error", "„koniec tury” nie zamyka rundy");
    const none = matchFlowCommand("banan", wingspan);
    assert.equal(none.kind, "error");
    if (none.kind === "error") assert.match(none.reason, /Zagraj ptaka/);
  });
});
