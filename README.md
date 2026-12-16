# Uniwersalny Kalkulator Punktów do Gier Planszowych

Deterministyczny silnik reguł (Feature-Flag Rule Engine) + AI jako jednorazowy konfigurator instrukcji.
Local-First PWA: bez kont, bez serwera, działa offline. Zero zależności npm.

## Status (plan MVP ze specyfikacji v1.2)

- [x] **Etap 1**: Core Engine (`src/engine`) + 7 szablonów gier i nakładek (`src/games`) + testy
- [x] **Etap 2**: PWA offline (`src/app`, `src/sw`, `public`)
- [x] **Etap 3**: Warstwa AI (`src/ai`, `src/app/aiViews.ts`): Kopiuj / Wklej, BYOK Gemini, Ekran Weryfikacji, edycja szablonów
- [ ] Etap 4: QR, PNG, głos, statystyki

## Komendy

Wymagania: Node >= 22.18 (uruchamia `.ts` bez flag) i TypeScript >= 5.7 (globalnie lub w `node_modules`).

| Komenda | Co robi |
|---|---|
| `npm test` | `node:test`: 155 testów silnika, szablonów, logiki partii i warstwy AI |
| `npm run typecheck` | 3 konfiguracje: aplikacja + testy, silnik i warstwa AI bez DOM, Service Worker |
| `npm run build` | `tsc` → `dist/` (czyste moduły ES) + lista plików i hash wersji w `dist/sw.js` |
| `npm run serve` | statyczny serwer `dist/` pod `http://127.0.0.1:8765` |

`dist/` można wrzucić na dowolny hosting statyczny (np. GitHub Pages). Wszystkie ścieżki są względne.

## Architektura

| Warstwa | Pliki | Uwagi |
|---|---|---|
| Core Engine | `src/engine/*` | `calculateMatch`, `composeManifest`, `sanitizeManifest`. `tsconfig.engine.json` nie zna DOM ani Node. |
| Szablony | `src/games/templates.ts` | 7 gier, 7 nakładek (w tym Kaskadia solo). |
| Logika partii | `src/app/match.ts`, `format.ts` | Bez DOM: tworzenie partii, niemutujące zmiany wpisów, rekord solo. Testowane w Node. |
| Warstwa AI | `src/ai/*` | Kontrakt i katalog modułów, generatory promptów, parser brudnych odpowiedzi, klient Gemini (wstrzykiwany `fetch`), model szkicu. Bez DOM. |
| UI | `src/app/views.ts`, `controls.ts`, `aiViews.ts`, `main.ts` | Hash-routing, widok Krok po kroku / Tabela, Bottom Sheet, remis, podium. |
| Pamięć | `src/app/db.ts` | IndexedDB: `manifests`, `patches`, `matches`, `players`, `settings`. |
| Offline | `src/sw/sw.ts` | Cache-First. Nowa wersja czeka na „Aktualizuj”; przycisk jest ukryty w trakcie aktywnej partii. |

Partia zapisuje `manifest_snapshot` od startu, więc edycja szablonu nie zmienia historii. Każde kliknięcie jest od razu zapisywane (autozapis i wznawianie partii).

## Rozszerzenia kontraktu (specyfikacja v1.2)

- `tie_breaker_chain.source_value`: `points` | `input` | `input_count`.
- `round_tracker.clamp_mode: "cumulative"` (Azul).
- `round_tracker.round_labels`: opcjonalne etykiety rund (np. „Wyzwania I/II”).
- `solo_config.solo_thresholds` → `MatchResult.solo` (osiągnięta ranga, następny próg, rekord osobisty).

## Warstwa AI (Etap 3)

- **Kopiuj / Wklej** (bez klucza): prompt dla nowej gry (GameManifest + ai_audit) albo parser różnicowy dla dodatku (RulePatch + ai_audit, z osadzonym JSON-em gry bazowej). Wklejona odpowiedź może zawierać tekst, bloki ```json, komentarze i przecinki na końcu.
- **BYOK Gemini**: `POST /v1beta/models/{model}:generateContent`, klucz w nagłówku `x-goog-api-key`, PDF i zdjęcia jako `inlineData` (Base64), `responseMimeType: "application/json"`. Domyślny model: alias `gemini-flash-latest` (do zmiany w ustawieniach, z listą modeli z API).
  - Limity: PDF 20 MB, zdjęcie 8 MB, razem 30 MB, do 8 plików. Zdjęcia: dłuższy bok do 1600 px, JPEG 85%.
  - Klucz: rekord `ai` w tabeli `settings`. `exportableSettings()` wyklucza `ai` i `draft` z eksportu.
- **Ekran Weryfikacji**: pasek pewności, ostrzeżenia, zasady poza katalogiem, poprawki walidatora, cytaty przy wierszach, edycja / dodawanie / usuwanie / kolejność wierszy, parametry każdego modułu, metadane, remisy, podgląd arkusza, surowy JSON. Szkic przetrwa przeładowanie strony.
- **Biblioteka**: ⚙ przy grze → edycja szablonu i nakładek, usuwanie własnych, przywracanie oryginału z pakietu. Historia partii jest bezpieczna dzięki `manifest_snapshot`.

## Testy w przeglądarce

`e2e/*.playwright.js` to scenariusze dla Playwright (`browser_run_code`): wszystkie kontrolki, remis, solo, limity graczy, tryb offline, import AI przez Kopiuj / Wklej oraz BYOK z przechwyconym API Gemini (`e2e/fixtures`: PDF i zdjęcie 2400×1800). Nie są częścią `npm test`, bo wymagają przeglądarki.
