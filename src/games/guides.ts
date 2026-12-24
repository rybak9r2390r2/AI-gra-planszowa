// Lista Przewodników. Nowa gra: plik guide<Gra>.ts z obiektem GuideSpec i wpis tutaj.
import { myceliaGuide } from "./guideMycelia.ts";
import { runedarGuide } from "./guideRunedar.ts";
import { sandcastlesGuide } from "./guideSandcastles.ts";
import type { GuideSpec } from "./guideTypes.ts";

export const GUIDES: readonly GuideSpec[] = [myceliaGuide, runedarGuide, sandcastlesGuide];
export const findGuide = (id: string): GuideSpec | undefined => GUIDES.find((g) => g.id === id);
