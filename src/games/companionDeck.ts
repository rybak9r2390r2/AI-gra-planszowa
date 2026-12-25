// Liczebność zestawów według ekranu konfiguracji PC. Kolejno ptaki, bonusy i cele.
export const sets = {
  base: ["Wersja podstawowa", 170, 26, 16],
  swift: ["Szybki start", 10, 0, 0],
  europe: ["Ptaki Europy", 81, 5, 10],
  ocean: ["Ptaki Oceanii", 95, 5, 8],
  asia: ["Ptaki Azji", 90, 11, 0],
  uk: ["Ptaki brytyjskie", 25, 0, 0],
  east: ["Dodatkowe ptaki Azji", 25, 0, 0],
  continent: ["Ptaki Europy kontynentalnej", 25, 0, 0],
  usa: ["Ptaki Stanów Zjednoczonych", 25, 0, 0],
} as const;
export type SetId = keyof typeof sets;
export type Deck = { selected: SetId[]; ravens: boolean };
export function pcDeck(): Deck {
  return { selected: ["base","swift","europe","ocean","asia"], ravens: false };
}
export function size(deck: Deck) {
  let birds=0, bonuses=0, goals=0;
  for (const id of new Set(deck.selected)) {
    const [,b,c,g]=sets[id];
    birds+=b; bonuses+=c; goals+=g;
  }
  if (deck.selected.includes("base") && !deck.ravens) birds-=2;
  return {birds, bonuses, goals};
}
