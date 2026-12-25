import { Platform } from "react-native";
import { offeredOn, type CatalogModel } from "@inborn/core";

export const offeredHere = (model: CatalogModel): boolean => offeredOn(model, Platform.OS === "web" ? "web" : "mobile");
