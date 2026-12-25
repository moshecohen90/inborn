import type { LicenceTier } from "@inborn/core";
import { chooseFile, type ChosenFile } from "./chooseFile";
import { readsPhotos } from "./extract";
import { FREE_PAGE_CAP, type DocumentLibrary } from "./library";
import { PICK_TYPES, pickedName, sniffPicked } from "./office";
import { runPick } from "./pickPlan";
import type { PickOutcome } from "./pickOutcome";

export type { PickOutcome } from "./pickOutcome";

/** The attach sheet's "Add a file": pick, import into the library, hand back the id. */
export async function pickIntoLibrary(library: DocumentLibrary, tier: LicenceTier, attachedCount: number, choose: () => Promise<ChosenFile | null> = () => chooseFile(PICK_TYPES)): Promise<PickOutcome> {
  return runPick(tier, attachedCount, {
    choose,
    nameOf: (file) => pickedName(file.uri, file.name),
    kindOf: sniffPicked,
    readsPhotos: readsPhotos(),
    importFile: (uri, name) => library.importFile(uri, name, { pageCap: tier === "free" ? FREE_PAGE_CAP : undefined }),
  });
}
