// Lista Przewodników. Nowa gra: plik guide<Gra>.ts z obiektem GuideSpec i wpis tutaj.
import { critterGuide } from "./guideCritter.ts";
import { myceliaGuide } from "./guideMycelia.ts";
import { runedarGuide } from "./guideRunedar.ts";
import { sandcastlesGuide } from "./guideSandcastles.ts";
import { trainGuide } from "./guideTrain.ts";
import { wingspanGuide } from "./guideWingspan.ts";
import type { GuideSpec } from "./guideTypes.ts";

export const GUIDES: readonly GuideSpec[] = [wingspanGuide, myceliaGuide, runedarGuide, sandcastlesGuide, trainGuide, critterGuide];
export const findGuide = (id: string): GuideSpec | undefined => GUIDES.find((g) => g.id === id);
