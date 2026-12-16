# Uniwersalny Kalkulator Punktów do Gier Planszowych

Deterministyczny silnik reguł (Feature-Flag Rule Engine) + AI jako jednorazowy konfigurator instrukcji.

## Status (plan MVP z specyfikacji v1.1)

- [x] **Etap 1**: Core Engine (`src/engine`) + testy + 7 szablonów gier (`src/games`)
- [ ] Etap 2: PWA offline (IndexedDB, widoki, Bottom Sheet, podium)
- [ ] Etap 3: Warstwa AI (pdf.js, Kopiuj/Wklej, BYOK, ekran weryfikacji)
- [ ] Etap 4: QR, PNG, głos, statystyki

## Komendy

```
npm test          # node --test (Node >= 22.6 z obsługą TypeScript; bez zależności)
npm run typecheck # wymaga: npm i -D typescript @types/node
```

## Odstępstwa od specyfikacji (do decyzji)

- Testy na wbudowanym `node:test` zamiast Vitest (rejestr npm był niedostępny przy budowie). Przejście na Vitest to zmiana importów.
- `tie_breaker_chain`: dodano `source_value` (`points` | `input` | `input_count`). W 7 Cudach remis rozstrzyga liczba monet, a wiersz `coins` daje tylko ⌊monety/3⌋. We Wsiąść do Pociągu liczy się liczba biletów, nie ich punkty.
- Azul: `round_tracker` z `clamp_mode: "cumulative"` (tor nie schodzi poniżej 0). Domyślne zachowanie `clamp_min_per_round` zgodnie ze specyfikacją zeruje każdą rundę osobno.
- Nagrody w szablonach Kaskadii i Zwierzęcych Rewolucji są orientacyjne (patrz `source_notes`).
