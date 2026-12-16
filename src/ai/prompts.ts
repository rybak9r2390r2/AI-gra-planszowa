// Generatory promptów: nowa gra (GameManifest + ai_audit) i parser różnicowy (RulePatch + ai_audit).
import type { GameManifest } from "../engine/index.ts";
import { AUDIT_SHAPE, MANIFEST_SHAPE, MODULE_DOCS, PATCH_SHAPE } from "./contract.ts";

export interface PromptOptions {
  /** Nazwa gry wpisana przez gracza (pomaga AI, gdy instrukcja jest niepełna). */
  gameName?: string;
  /** Wklejony tekst zasad lub zasady domowe. */
  notes?: string;
  /** Czy do wiadomości dołączono pliki (PDF / zdjęcia). */
  hasAttachments?: boolean;
  /** Tryb „z wiedzy AI”: brak instrukcji, AI korzysta z własnej wiedzy o grze. */
  fromKnowledge?: boolean;
}

/** 6 żelaznych reguł (Część 4.3). Wspólne dla obu promptów. */
export const IRON_RULES = [
  "ZAMKNIĘTY KATALOG MODUŁÓW: używaj wyłącznie modułów z katalogu poniżej i wyłącznie opisanych parametrów. Nie wymyślaj wzorów, kodu ani nowych pól.",
  "KOLEJNOŚĆ Z NOTESU PUNKTACJI: kolejność rows[] ma odpowiadać papierowemu arkuszowi punktacji (lub kolejności podliczania z instrukcji).",
  "PUNKTY ≠ SZTUKI: żetony/zasoby liczone w sztukach to ratio_multiplier; karty o różnych, wydrukowanych wartościach to direct_sum z input_mode \"additive_list\"; kary wpisywane jako liczby dodatnie to direct_sum z sign: -1.",
  "OBOWIĄZKOWO SPRAWDŹ REMISY I PRZEWAGI: wypełnij rules.tie_breakers (z source_row_id, gdy kryterium to istniejący wiersz; source_value \"input\" dla surowej liczby sztuk, \"input_count\" dla liczby pozycji listy) oraz tie_rule w każdym majority_ranking.",
  "SKALOWANIE POD LICZBĘ GRACZY: gdy nagrody zależą od liczby graczy (np. inna punktacja w grze 2-osobowej), użyj rewards_by_players z kluczami \"2\", \"3+\" itd.",
  "ZAKAZ ZGADYWANIA CICHCEM: każdą niepewną lub niemożliwą do wyrażenia zasadę wpisz jawnie do ai_audit.unmapped_rules albo ai_audit.warnings. Lepiej zostawić pole direct_sum z podpowiedzią hint niż zgadywać wzór.",
];

function catalog(): string {
  return MODULE_DOCS.map(
    (m) => `- ${m.name} (${m.label}): ${m.use}\n  params: ${m.params}\n  przykład params: ${JSON.stringify(m.example)}`,
  ).join("\n");
}

function sourceSection(o: PromptOptions): string {
  const parts: string[] = [];
  if (o.gameName?.trim()) parts.push(`Gra: ${o.gameName.trim()}`);
  if (o.hasAttachments) parts.push("Instrukcja (PDF lub zdjęcia stron z punktacją / notesu) jest dołączona do tej wiadomości.");
  if (o.notes?.trim()) parts.push(`Tekst zasad / zasady domowe od gracza:\n"""\n${o.notes.trim()}\n"""`);
  if (o.fromKnowledge) {
    parts.push(
      "TRYB Z WIEDZY AI: gracz nie dołączył instrukcji. Odtwórz punktację z własnej wiedzy o tej grze, ustaw confidence najwyżej 0.6 i dodaj do warnings uwagę, że punktację trzeba sprawdzić z instrukcją.",
    );
  }
  if (!parts.length) parts.push("Instrukcja zostanie wklejona lub dołączona przez gracza poniżej tej wiadomości.");
  return parts.join("\n\n");
}

const COMMON_TAIL = `Zasady wyjścia:
- Odpowiedz WYŁĄCZNIE jednym obiektem JSON (bez komentarzy, bez tekstu przed i po). Liczby jako liczby, nie tekst.
- Etykiety (label, hint, title) po polsku, krótkie, w języku notesu punktacji.
- hint: jedno zdanie przypominające graczowi, co policzyć (np. „1 pkt za każde jajo na kartach”).
- Wentyl bezpieczeństwa "manual_bonus" jest zawsze włączony; nie twórz osobnego wiersza na „inne punkty”.
- Nie modeluj geometrii planszy ani losowych kart celów: daj zwykły direct_sum z podpowiedzią.`;

export function buildGamePrompt(o: PromptOptions = {}): string {
  return `Jesteś konfiguratorem kalkulatora punktów do gier planszowych. Nie liczysz punktów i nie piszesz kodu: czytasz instrukcję i zwracasz listę przełączników (które moduły silnika włączyć i z jakimi parametrami).

${sourceSection(o)}

ŻELAZNE REGUŁY:
${IRON_RULES.map((r, i) => `${i + 1}. ${r}`).join("\n")}

KATALOG MODUŁÓW (jedyne dozwolone wartości pola "module"):
${catalog()}

SCHEMAT:
${MANIFEST_SHAPE}

${AUDIT_SHAPE}

${COMMON_TAIL}

Zwróć dokładnie:
{ "manifest": GameManifest, "ai_audit": ai_audit }`;
}

export interface PatchPromptOptions extends PromptOptions {
  /** Np. „Dodatek: Oceania”, „Wariant zaawansowany”, „Tryb solo”. */
  patchName?: string;
  type?: "variant" | "expansion" | "solo";
}

export function buildPatchPrompt(base: GameManifest, o: PatchPromptOptions = {}): string {
  const what = o.patchName?.trim() ? `Nakładka: ${o.patchName.trim()}${o.type ? ` (typ: ${o.type})` : ""}` : "";
  return `Jesteś konfiguratorem kalkulatora punktów do gier planszowych w trybie PARSERA RÓŻNICOWEGO. Masz gotowy manifest gry bazowej. Przeczytaj instrukcję dodatku / wariantu / trybu solo i zwróć WYŁĄCZNIE kompaktową nakładkę RulePatch ze zmianami względem gry bazowej. Nie powtarzaj niezmienionych wierszy.

${what ? what + "\n\n" : ""}${sourceSection(o)}

MANIFEST GRY BAZOWEJ (tylko do odczytu; odwołuj się do istniejących "id" wierszy):
\`\`\`json
${JSON.stringify(base, null, 2)}
\`\`\`

ŻELAZNE REGUŁY:
${IRON_RULES.map((r, i) => `${i + 1}. ${r}`).join("\n")}
7. Nowe wiersze wstawiaj przez add_rows z after_row_id wskazującym istniejący wiersz (zachowaj kolejność notesu); zmienione przez replace_row; usunięte przez remove_row. target_game_id = "${base.meta.game_id}".
8. Zmiana limitu graczy: modify_meta.players. Tryb solo: type "solo", priority 90, solo_config z progami rang, a przewagi zamień przez replace_row (np. na tiered_table).
9. Warianty wzajemnie wykluczające się (np. strona A / strona B planszy) dostają tę samą exclusive_group.

KATALOG MODUŁÓW (jedyne dozwolone wartości pola "module"):
${catalog()}

SCHEMAT:
${PATCH_SHAPE}

Row ma kształt jak w rows[] gry bazowej: { "id", "label", "group"?, "hint"?, "module", "params", "caps"? }.

${AUDIT_SHAPE}

${COMMON_TAIL}

Zwróć dokładnie:
{ "patch": RulePatch, "ai_audit": ai_audit }`;
}
