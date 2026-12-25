import type { CatalogModel, OfferSurface } from "./types";

/** The catalog still describes every model a device may hold; this says which of them a surface puts forward. */
export const offeredOn = (model: CatalogModel, surface: OfferSurface): boolean => !model.offeredIn || model.offeredIn === surface;
