import androidWriters from "./androidWriters.json";
import { isNewAndroidChip } from "./speed";
import type { CatalogModel, OfferSurface } from "./types";

/** What decides on Android which text model a phone gets. */
export interface AndroidPhone {
  ramGB: number;
  /** As androidChipName gives it; without it the phone counts as one with an unknown chip. */
  chipName?: string | null;
  /** Ids of the models on the phone or on their way to it. */
  held?: readonly string[];
}

/** The one text model an Android phone is offered: the one it already holds, else the largest its memory and its chip carry; null when it has too little memory for any. */
export function androidWriter({ ramGB, chipName, held = [] }: AndroidPhone): string | null {
  const carried = androidWriters.filter((r) => ramGB >= r.minRamGB);
  return (carried.find((r) => held.includes(r.model)) ?? carried.find((r) => !r.newChip || isNewAndroidChip(chipName)))?.model ?? null;
}

/** The catalog still describes every model a device may hold; this says which of them a surface puts forward. Without `phone`: on at least one device of that kind. */
export function offeredOn(model: CatalogModel, surface: OfferSurface, phone?: AndroidPhone): boolean {
  if (surface === "android" && model.role === "chat") return phone ? androidWriter(phone) === model.id : androidWriters.some((r) => r.model === model.id);
  return !model.offeredIn || model.offeredIn === surface || (model.offeredIn === "mobile" && surface !== "web");
}
