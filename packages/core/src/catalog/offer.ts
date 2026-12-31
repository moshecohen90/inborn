import androidWriters from "./androidWriters.json";
import type { CatalogModel, OfferSurface } from "./types";

/** The one text model an Android phone with this much memory is offered; null when it has too little for any. */
export const androidWriter = (ramGB: number): string | null => androidWriters.find((r) => ramGB >= r.minRamGB)?.model ?? null;

/** The catalog still describes every model a device may hold; this says which of them a surface puts forward. Without `ramGB`: on at least one device of that kind. */
export function offeredOn(model: CatalogModel, surface: OfferSurface, ramGB?: number): boolean {
  if (surface === "android" && model.role === "chat") return ramGB === undefined ? androidWriters.some((r) => r.model === model.id) : androidWriter(ramGB) === model.id;
  return !model.offeredIn || model.offeredIn === surface || (model.offeredIn === "mobile" && surface !== "web");
}
