# Uniwersalny Kalkulator Punktów do Gier Planszowych

**Aplikacja:** https://rybak9r2390r2.github.io/AI-gra-planszowa/

Deterministyczny silnik reguł (Feature-Flag Rule Engine) + AI jako jednorazowy konfigurator instrukcji.
Local-First PWA: bez kont, bez serwera, działa offline. Zero zależności npm.

## Status (plan MVP ze specyfikacji v1.2)

- [x] **Etap 1**: Core Engine (`src/engine`) + 7 szablonów gier i nakładek (`src/games`) + testy
- [x] **Etap 2**: PWA offline (`src/app`, `src/sw`, `public`)
- [x] **Etap 3**: Warstwa AI (`src/ai`, `src/app/aiViews.ts`): Kopiuj / Wklej, BYOK Gemini, Ekran Weryfikacji, edycja szablonów
- [x] **Etap 4**: udostępnianie (.json, link, QR), karta podium PNG, statystyki, dyktowanie głosowe (`src/share`, `src/app/stats.ts`, `voice.ts`, `podium.ts`)

Plan „Asystent Rozgrywki” (silnik klocków + skill AI):

- [x] **Etap 1**: silnik klocków `flow` bez UI (`src/engine/flow*.ts`, `validateFlow.ts`), flow dla Na Skrzydłach (+ Oceania) i Azula (`src/games/flows.ts`)
- [x] **Etap 2**: UI na telefonie (`src/app/flowController.ts`, `flowView.ts`, `dialog.ts`): pasek rundy i tury, szybkie przyciski, most do arkusza
- [x] **Etap 2.5**: układ „pilota” (dolne zakładki, jedna karta naraz) i komendy głosowe (`src/app/flowVoice.ts`)
- [x] **Asystent v2: Przewodnik Krok po Kroku** (`src/engine/guide*.ts`, `src/games/guides.ts`, `src/app/guide*.ts`): ekran startu ma „🧭 Przewodnik krok po kroku” zamiast przycisku Asystenta
- [ ] **Etap 3**: skill AI generujący flow
- [ ] **Etap 4**: czytnik kart (ESP32 BLE HID)

## Komendy

Wymagania: Node >= 22.18 (uruchamia `.ts` bez flag) i TypeScript >= 5.7 (globalnie lub w `node_modules`).

| Komenda | Co robi |
|---|---|
| `npm test` | `node:test`: 291 testów (silnik, Przewodnik Krok po Kroku, silnik klocków flow, ekran Asystenta, szablony, logika partii, warstwa AI, QR, kompresja, scalanie, statystyki, parser głosowy, IndexedDB, ikony PWA) |
| `npm run icons` | generuje ikony PNG (180, 192, 512) do `public/` bez zależności |
| `npm run typecheck` | 3 konfiguracje: aplikacja + testy, silnik i warstwa AI bez DOM, Service Worker |
| `npm run build` | `tsc` → `dist/` (czyste moduły ES) + lista plików i hash wersji w `dist/sw.js` |
| `npm run serve` | statyczny serwer `dist/` pod `http://127.0.0.1:8765` |

`dist/` można wrzucić na dowolny hosting statyczny. Wszystkie ścieżki są względne, więc aplikacja działa także w podkatalogu; `npm run check:paths` pilnuje tego po budowaniu.

## Publikacja (GitHub Pages)

Workflow `.github/workflows/pages.yml` przy każdym pushu do `main`: instaluje tylko kompilator TypeScript i typy Node (bez zależności runtime), sprawdza typy, uruchamia testy, buduje `dist/`, sprawdza ścieżki i publikuje.

Jednorazowo w repozytorium: **Settings → Pages → Build and deployment → Source: GitHub Actions**. Na telefonie otwórz adres aplikacji i wybierz „Dodaj do ekranu głównego” (Android: „Zainstaluj aplikację”). Nowa wersja nie przeładowuje strony sama: przycisk „Aktualizuj” pojawia się poza aktywną partią.

## Architektura

| Warstwa | Pliki | Uwagi |
|---|---|---|
| Core Engine | `src/engine/*` | `calculateMatch`, `composeManifest`, `sanitizeManifest`. `tsconfig.engine.json` nie zna DOM ani Node. |
| Szablony | `src/games/templates.ts` | 7 gier, 7 nakładek (w tym Kaskadia solo). |
| Logika partii | `src/app/match.ts`, `format.ts` | Bez DOM: tworzenie partii, niemutujące zmiany wpisów, rekord solo. Testowane w Node. |
| Warstwa AI | `src/ai/*` | Kontrakt i katalog modułów, generatory promptów, parser brudnych odpowiedzi, klient Gemini (wstrzykiwany `fetch`), model szkicu. Bez DOM. |
| Udostępnianie | `src/share/*` | Koder QR (ISO/IEC 18004, bez bibliotek), kompresja linku (`CompressionStream("deflate-raw")` + Base64URL), paczki .json i plan scalania. |
| UI | `src/app/views.ts`, `controls.ts`, `aiViews.ts`, `shareViews.ts`, `main.ts` | Hash-routing, widok Krok po kroku / Tabela, Bottom Sheet, remis, podium. |
| Przewodnik | `src/engine/guide.ts`, `guideTypes.ts`, `sanitizeGuide.ts`, `src/games/guides.ts`, `src/app/guideController.ts`, `guideView.ts`, `guideVoice.ts` | Czyste przejścia kroków (bez DOM i Node), model ekranu testowany w Node, widok `#/guide/<partia>`. |
| Asystent (UI) | `src/app/flowController.ts`, `flowView.ts`, `flowVoice.ts`, `dialog.ts` | Model ekranu bez DOM (testy w Node), widok `#/assist/<partia>`, okna `<dialog>` zamiast `confirm()`. |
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

## Etap 4

- **Udostępnianie gry**: ⚙ przy grze → „📤 Udostępnij”. Link `…#import=1<Base64URL(deflate-raw(JSON))>`, kod QR w SVG (poziom M, a gdy się nie zmieści: L) i plik .json. Otwarcie linku prowadzi do ekranu importu, a ładunek znika z historii przeglądarki.
- **Kopia zapasowa**: Biblioteka → „Twoje dane”. Gry, nakładki, historia, gracze i bezpieczne ustawienia. Klucz API i szkic są wykluczone podwójnie: osobny rekord `ai` w `settings` oraz rekurencyjne usuwanie pól typu `*api_key*`, `*token*`, `*secret*` przy eksporcie i imporcie.
- **Import ze scalaniem**: każda pozycja ma status nowe / już masz / różni się. Nowe są dodawane, identyczne pomijane, a dla różniących się domyślnie zostaje Twoja wersja (wybór nadpisania pojedynczo lub hurtem). Zapis w jednej transakcji IndexedDB. Limit rozpakowania linku: 2 MB.
- **Karta podium**: PNG 1080×1350 rysowane na `<canvas>`. Pobranie albo Web Share API z plikiem, gdy przeglądarka to obsługuje.
- **Statystyki**: zakończone partie, filtr po grze i graczu; partie, zwycięstwa (remis o 1. miejsce = zwycięstwo każdego; partie solo się nie liczą), średnie, rekordy.
- **Dyktowanie**: przycisk 🎤 tylko przy dostępnym `SpeechRecognition` / `webkitSpeechRecognition`. Lokalny parser fraz („Ania 14”, „ptaki 38”, „dla Ani jaja dwanaście”, „Bartek najdłuższa trasa tak”), liczby słownie do 999, odmiana imion. Żółty pasek podglądu z wynikiem punktowym; bez „Zatwierdź” nic się nie zapisuje.
- **Oszczędny tryb Gemini** (domyślnie włączony): Gemini 2.x dostaje `thinkingBudget: 0` (Pro: 128), a Gemini 3+ i aliasy `*-latest` dostają `thinkingLevel: "minimal"`, potem `"low"`, potem bez ustawienia, gdy model odrzuci wartość. Działające ustawienie jest zapamiętywane per model.

## Asystent Rozgrywki (Etap 1: silnik)

Opcjonalne pole `flow` w GameManifest opisuje przebieg gry 7 klockami: `variables`, `setup`, `rounds`, `turn_actions`, `triggers`, `end_of_round`, `end_of_game`. Gry bez `flow` działają jak dotąd (tryb „Tylko policz punkty”). Silnik kompiluje się w `tsconfig.engine.json` (bez DOM i Node).

- **Model zdarzeń (event sourcing)**: partia zapisuje w `MatchRecord.flow_state` tylko listę zdarzeń (`{ version: 1, events }`), a stan wylicza `replayFlow()`. Zdarzenia: `COMPLETE_SETUP`, `PERFORM_ACTION`, `ADJUST_VAR`, `ADJUST_BUDGET`, `END_TURN`, `END_ROUND`, `FINISH_GAME`, `UNDO`, `CARD_SCANNED`. Wszystko przechodzi przez `dispatchFlow()`. Odrzucone zdarzenie (np. `no_budget`, `wrong_phase`) nie trafia do historii. `UNDO` usuwa ostatni wpis.
- **Fazy**: setup → playing → round_end (wyczerpany budżet akcji) → game_end → finished.
- **Zmienne**: `ADJUST_VAR` bez `playerId` dotyczy bieżącego gracza; wartości są przycinane do min/max. Zmienna o zasięgu rundy, powiązana z wierszem rundowym, przy `END_ROUND` trafia do bieżącej rundy arkusza i się zeruje.
- **Most do arkusza**: `exportFlowToScoreSheet()` przenosi zmienne do wpisów arkusza punktacji (`applyFlowToScoreSheet()` w `src/app/match.ts`).
- **Dodatki do schematu z planu**: `FlowVariableDef.score_part` (`main` / `penalty`, np. mur i podłoga w Azulu), `rounds.actions_per_turn` (domyślnie 1), `COMPLETE_SETUP.firstPlayerId`, `END_ROUND.last` (gry bez stałej liczby rund), `round_activity` (koniec gry archiwizuje bieżącą rundę tylko, gdy coś się w niej wydarzyło) oraz `operations.flow` w nakładkach (`FlowPatch`: `replace`, `add_variables`, `add_setup`, `add_actions`, `extend_actions`, `add_end_of_round`, `add_end_of_game`, `modify_rounds`).
- **Walidator** `validateFlow()`: błędy powyżej 6 akcji lub 3 kroków na akcję; ostrzeżenia powyżej 4 wyzwalaczy lub 24 zmiennych. Próbna rozgrywka (`dryRun`): najtańsza akcja aż do wyczerpania budżetu (albo N tur przy ręcznym końcu rundy), bez naruszeń min/max, a wynik `exportFlowToScoreSheet()` musi przejść walidator arkusza.
- **Udostępnianie**: link i QR niosą tylko punktację (bez `flow`), bo flow nie mieści się w kodzie QR. Pełna gra z Asystentem idzie przez plik .json. Import paczki „tylko punktacja” zachowuje lokalny flow.
- **Pakiet startowy**: `STARTER_PACK_VERSION = 4`, więc istniejące instalacje dostają flow dla Na Skrzydłach i Azula.

## Asystent Rozgrywki (Etap 2: ekran na telefonie)

- **Start**: gra z `flow` ma dwa przyciski: „🧭 Zagraj z Asystentem” (ekran `#/assist/<partia>`) i „Tylko policz punkty” (dotychczasowy arkusz). Gry bez `flow` mają jeden przycisk, jak dotąd.
- **Przygotowanie**: checklista (odhaczanie tylko pomaga, niczego nie blokuje), reguły sumy z licznikami −/+ dla każdego gracza (np. 5 kart + pożywienie), na końcu „Kto zaczyna?”: przycisk z imieniem każdego gracza i „🎲 Losuj”. Jeden klik startuje grę.
- **Runda**: pasek w nagłówku, np. „Runda 1/4 · Tura: Ania · Pozostało: 8 akcji”. Duże przyciski akcji (wyłączone, gdy koszt przekracza budżet). „Uczę się zasad” pokazuje kroki przy akcjach, „Znam zasady” same przyciski (ustawienie `assistant_learning`).
- **Po akcji**: karta z przypomnieniami i szybkimi przyciskami. Przyciski zawsze podają gracza, który wykonał akcję, nawet gdy turę ma już następny gracz.
- **Kolory `score_part`**: `main` na zielono, `penalty` na czerwono z minusem (np. podłoga Azula „−2”).
- **Koniec rundy**: przy budżecie akcji panel pojawia się sam; w trybie `manual_end` przycisk „⏹ Koniec rundy”. Panel ma checklistę `end_of_round` i liczniki zmiennych rundowych. Gry bez stałej liczby rund pytają o koniec gry tekstem z `rounds.end_game_question` (Azul: „Ktoś ukończył poziomy rząd muru?”, domyślnie „Czy to była ostatnia runda?”), a przy `manual_pick` drugie okno pyta, kto zaczyna następną rundę.
- **Arkusz w dowolnej chwili**: „📋 Arkusz punktów” wpisuje bieżące wartości zmiennych do powiązanych wierszy (nadpisuje tylko te wiersze) i otwiera arkusz. „🧭 Wróć do Asystenta” wraca bez utraty stanu. „🏁 Przejdź do punktacji” kończy grę (`FINISH_GAME`) i otwiera arkusz do dopisania reszty punktów.
- **Cofnij** jest zawsze na dole ekranu (zdarzenie `UNDO`). Każde kliknięcie zapisuje się od razu, więc przeładowanie strony niczego nie gubi.
- **Okna dialogowe**: wszystkie 7 wywołań `confirm()` zastąpił `<dialog>` (`ask()` / `choose()`), poza `#app`, z Esc i kliknięciem tła jako „Anuluj”. Test pilnuje, że w `src/app` nie ma `confirm/alert/prompt`.
- **Pakiet startowy**: `STARTER_PACK_VERSION = 5` (pytanie końca gry w Azulu).

## Asystent Rozgrywki (Etap 2.5: układ „pilota” i głos)

Silnik (`src/engine`) i zapis partii (`flow_state` v1) bez zmian; zmienił się tylko ekran.

- **Pasek górny**: status („Runda 1/4 · Tura: Ania · Pozostało: 8 akcji”), ↩️ Cofnij i ⚙️ ustawienia partii (Uczę się / Znam zasady, 🔊 lektor, motyw, Biblioteka gier, „Zakończ grę teraz”).
- **Dolne zakładki**: 🧭 Teraz (bieżący krok), 👥 Gracze (liczniki −/+ wszystkich zmiennych i pozostałych akcji), 📋 Etapy (przegląd przebiegu i zasad, bieżący etap podświetlony), 🏁 Arkusz (wpisuje wartości i otwiera arkusz; „🧭 Wróć do Asystenta” wraca na zakładkę Teraz).
- **Teraz = jedna karta naraz** z kropkami postępu („Krok 2 z 3”), „← Wstecz” i dużymi przyciskami (64 px) na dole ekranu, w strefie kciuka:
  - przygotowanie: checklista → każda reguła sumy osobno → „Kto zaczyna?” (imiona + 🎲 Losuj); „Pomiń przygotowanie »” przeskakuje do wyboru gracza;
  - tura: (A) kafelki akcji, (B) karta akcji z krokami (tryb nauki), przypomnieniami, szybkimi przyciskami i „Następny gracz: Bob →” albo „Zakończ rundę →”. W trybie „Znam zasady” akcja bez szybkich przycisków od razu przekazuje turę;
  - koniec rundy: wyniki rundy → porządki → pytanie z `end_game_question` na całym ekranie → „Kto zaczyna kolejną rundę?” (zamiast okien `<dialog>`);
  - koniec gry: wyniki końcowe → przypomnienia → „🏁 Przejdź do punktacji”.
- **Komendy głosowe** (🎤 obok głównego przycisku, tylko gdy przeglądarka ma `SpeechRecognition`): `flowVoice.ts` dopasowuje frazę do przycisków widocznych na karcie, bez polskich znaków i końcówek („ptak” → Zagraj ptaka, „nektar las”, „znacznik”, „Ania”, „losuj”, „tak” / „nie”). „dalej”, „gotowe”, „następny”, „koniec tury” uruchamiają główny przycisk, „cofnij” cofa. Niejednoznaczna fraza (np. samo „nektar”) nic nie robi i podpowiada warianty. Komenda działa od razu (jak kliknięcie), a komunikat pokazuje, co wykonała.
- **Lektor** (🔊, domyślnie wyłączony, `speechSynthesis`): czyta przypomnienia po akcji i turę, np. „Tura: Bob. Zostało 7 akcji.”, oraz koniec rundy i gry.

## Asystent Rozgrywki v2: Przewodnik Krok po Kroku

Telefon prowadzi stół etap po etapie: instrukcja, przykład, szczegóły z dodatków, ściągawka tury i pytanie do AI. Nikt nie wpisuje danych za graczy, a nic nie blokuje gry: zielony przycisk jest zawsze aktywny, Cofnij i skok do dowolnego kroku działają w każdej chwili. Punkty liczy się na końcu w istniejącym Arkuszu Punktów.

- **Start**: gra z polem `guide` ma na ekranie startu „🧭 Przewodnik krok po kroku” i „Tylko policz punkty”. Dawny przycisk „Zagraj z Asystentem” zniknął. Silnik `src/engine/flow.ts` zostaje bez zmian pod przyszły tryb z czytnikiem kart (NFC/Arduino); stare partie z Asystentem nadal się wznawiają.
- **Kontrakt** (`src/engine/guideTypes.ts`): `GameManifest.guide?: GameGuideSpec` (`version: 1`, `steps: GuideStep[]`), krok: `phaseLabel`, `kind` (`setup` / `turn` / `round_end` / `game_end`), `title`, `description`, `example?`, `details?`, `actions?` (kafelki tury z `steps`, `reminder`, `voice_aliases`), `doneLabel?`, `repeatLoopTargetId?`. Dodatki do schematu: `repeatLabel?` (napis przycisku następnej rundy), token `{N}` w tekstach (numer rundy w grach z pętlą), w `GuideState` opcjonalne `completedRounds` (runda każdego wpisu, żeby Cofnij przywracał numer rundy) i `finished`.
- **Silnik** (`src/engine/guide.ts`): `initGuide`, `completeCurrentStep`, `repeatRound`, `undoLastStep`, `jumpToStep` oraz `rewindTo` (Historia). `completedStepIds` to dziennik kliknięć „ZALICZONE”; skok nie zmienia dziennika, więc Cofnij zawsze wraca do ostatnio zaliczonego kroku.
- **Nakładki**: `RulePatch.operations.guide` (`replace`, `extend_steps` po `step_id` albo `kind`). Oceania dopisuje nektar do szczegółów przygotowania, tur, końców rund i końca gry. Dopisek do nieistniejącego kroku jest pomijany z ostrzeżeniem, bez blokowania gry.
- **Zapis**: `MatchRecord.guide_state` w IndexedDB po każdym „ZALICZONE”, Cofnij i skoku; przeładowanie i tryb offline wracają do tego samego kroku. Link i QR niosą tylko punktację, pełna gra z przewodnikiem idzie przez plik .json; import linku nie kasuje lokalnego przewodnika. `STARTER_PACK_VERSION = 6`.
- **Ekran** (`#/guide/<partia>`, domyślnie jasny motyw z własnym przełącznikiem): górny pasek (← gra, 🎤, 🔊), Ukończone (ostatni krok z Cofnij, starsze zwinięte), karta TERAZ z odznaką „★ TERAZ · KROK X z Y · FAZA”, przycisk „✔ ZALICZONE — DALEJ” (w turze „KONIEC RUNDY X”, w Azulu „Nie — następna runda” / „Tak — przejdź do Arkusza Punktów”, na końcu „🏁 PRZEJDŹ DO ARKUSZA PUNKTÓW”), zwijana lista DALEJ (N) ze skokiem, dolne zakładki Przewodnik · Arkusz Punktów (z „← Wróć do Przewodnika”) · Historia (cofnięcie do wybranego wpisu) · Zasady (mapa etapów, ściągawka tury, motyw, „Czytaj automatycznie po zmianie kroku”, reset).
- **Głos** (`guideVoice.ts`, lokalny parser): „zaliczone / dalej / gotowe / następny”, „cofnij / wstecz”, „czytaj”, „szczegóły / dodatki”, „arkusz / punkty”, nazwy i synonimy kafelków („ptak”, „jedzenie”, „jaja”, „karty”), a na karcie pętli „nie” / „tak”. **Lektor** 🔊 czyta tytuł, opis i przykład; ponowne kliknięcie zatrzymuje.
- **🤖 Zapytaj AI o zasadę**: modal zna grę, dodatki i bieżący krok; opcjonalne zdjęcie karty (skalowanie na `<canvas>`). Z kluczem Gemini odpowiedź tekstowa (`responseFormat: "text"`) z „🔊 Przeczytaj odpowiedź”; bez klucza „Skopiuj pytanie z kontekstem” i link do wpisania klucza.

## Telefony (iOS / Android)

- **Ikony**: `apple-touch-icon.png` 180×180 dla iOS (Safari ignoruje SVG) oraz PNG 192 i 512 (także `maskable`) w manifeście. Generuje je `npm run icons`; test pilnuje, żeby pliki w `public/` zgadzały się z generatorem.
- **Komunikaty** są w osobnym kontenerze `#toast-root`, więc ich pojawienie się i zniknięcie nie przerysowuje widoku i nie zamyka klawiatury.
- **Zdarzenia w tle** (nowa wersja, gotowość offline, tekst mowy na żywo) nie przerysowują ekranu, gdy gracz pisze: czekają do opuszczenia pola. Gdy przerysowanie jednak nastąpi, aplikacja przywraca fokus i kursor.
- **IndexedDB**: w transakcjach zapisu nie ma `await` (Safari/WebKit zamyka nieaktywną transakcję). Pilnuje tego test statyczny oraz atrapa IndexedDB w trybie restrykcyjnym (`tests/fake-idb.ts`).
- **Aktualizacje**: po powrocie do aplikacji (poza partią) sprawdzana jest nowa wersja, najwyżej raz na 15 minut.

## Testy w przeglądarce

`e2e/*.playwright.js` to scenariusze dla Playwright (`browser_run_code`): wszystkie kontrolki, remis, solo, limity graczy, tryb offline, import AI przez Kopiuj / Wklej oraz BYOK z przechwyconym API Gemini (`e2e/fixtures`: PDF i zdjęcie 2400×1800), a w Etapie 4 (`e2e/etap4.playwright.js`) dyktowanie z atrapą `SpeechRecognition`, karta podium, statystyki, udostępnianie i import linku oraz kopii na drugim „telefonie”, a w `e2e/guide.playwright.js` Przewodnik (Na Skrzydłach + Oceania i Azul, głos, lektor, Historia, Zasady, AI, offline i przeładowanie), w `e2e/assistant.playwright.js` pełne partie z Asystentem (start przez `__app.startMatch("assistant")`) (Na Skrzydłach + Oceania, Azul) w układzie zakładek, z atrapą mikrofonu i lektora oraz sprawdzeniem, że tura i karta akcji mieszczą się na ekranie 390×844 bez przewijania. Nie są częścią `npm test`, bo wymagają przeglądarki.
