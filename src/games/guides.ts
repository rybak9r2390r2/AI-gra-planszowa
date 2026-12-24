// Lista Przewodników. Nowa gra: plik guide<Gra>.ts z obiektem GuideSpec i wpis tutaj.
import { runedarGuide } from "./guideRunedar.ts";
import { sandcastlesGuide } from "./guideSandcastles.ts";
import type { GuideSpec } from "./guideTypes.ts";

export const GUIDES: readonly GuideSpec[] = [runedarGuide, sandcastlesGuide];
export const findGuide = (id: string): GuideSpec | undefined => GUIDES.find((g) => g.id === id);
