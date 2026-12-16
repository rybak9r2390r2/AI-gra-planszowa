# Uniwersalny Kalkulator Punktów do Gier Planszowych

Deterministyczny silnik reguł (Feature-Flag Rule Engine) + AI jako jednorazowy konfigurator instrukcji.
Local-First PWA: bez kont, bez serwera, działa offline. Zero zależności npm.

## Status (plan MVP ze specyfikacji v1.2)

- [x] **Etap 1**: Core Engine (`src/engine`) + 7 szablonów gier i nakładek (`src/games`) + testy
- [x] **Etap 2**: PWA offline (`src/app`, `src/sw`, `public`)
- [ ] Etap 3: Warstwa AI (pdf.js, Kopiuj/Wklej, BYOK, ekran weryfikacji)
- [ ] Etap 4: QR, PNG, głos, statystyki

## Komendy

Wymagania: Node >= 22.18 (uruchamia `.ts` bez flag) i TypeScript >= 5.7 (globalnie lub w `node_modules`).

| Komenda | Co robi |
|---|---|
| `npm test` | `node:test`: 108 testów silnika, szablonów i logiki partii |
| `npm run typecheck` | 3 konfiguracje: aplikacja + testy, silnik bez DOM, Service Worker |
| `npm run build` | `tsc` → `dist/` (czyste moduły ES) + lista plików i hash wersji w `dist/sw.js` |
| `npm run serve` | statyczny serwer `dist/` pod `http://127.0.0.1:8765` |

`dist/` można wrzucić na dowolny hosting statyczny (np. GitHub Pages). Wszystkie ścieżki są względne.

## Architektura

| Warstwa | Pliki | Uwagi |
|---|---|---|
| Core Engine | `src/engine/*` | `calculateMatch`, `composeManifest`, `sanitizeManifest`. `tsconfig.engine.json` nie zna DOM ani Node. |
| Szablony | `src/games/templates.ts` | 7 gier, 7 nakładek (w tym Kaskadia solo). |
| Logika partii | `src/app/match.ts`, `format.ts` | Bez DOM: tworzenie partii, niemutujące zmiany wpisów, rekord solo. Testowane w Node. |
| UI | `src/app/views.ts`, `controls.ts`, `main.ts` | Hash-routing, widok Krok po kroku / Tabela, Bottom Sheet, remis, podium. |
| Pamięć | `src/app/db.ts` | IndexedDB: `manifests`, `patches`, `matches`, `players`, `settings`. |
| Offline | `src/sw/sw.ts` | Cache-First. Nowa wersja czeka na „Aktualizuj”; przycisk jest ukryty w trakcie aktywnej partii. |

Partia zapisuje `manifest_snapshot` od startu, więc edycja szablonu nie zmienia historii. Każde kliknięcie jest od razu zapisywane (autozapis i wznawianie partii).

## Rozszerzenia kontraktu (specyfikacja v1.2)

- `tie_breaker_chain.source_value`: `points` | `input` | `input_count`.
- `round_tracker.clamp_mode: "cumulative"` (Azul).
- `round_tracker.round_labels`: opcjonalne etykiety rund (np. „Wyzwania I/II”).
- `solo_config.solo_thresholds` → `MatchResult.solo` (osiągnięta ranga, następny próg, rekord osobisty).

## Testy w przeglądarce

`e2e/*.playwright.js` to scenariusze dla Playwright (`browser_run_code`). Przechodzą przez wszystkie kontrolki, remis, solo, limity graczy i tryb offline. Nie są częścią `npm test`, bo wymagają przeglądarki.
