import { Platform } from "react-native";
import { offeredOn, type CatalogModel } from "@inborn/core";

export const offeredHere = (model: CatalogModel, ramGB: number): boolean => offeredOn(model, Platform.OS === "web" ? "web" : Platform.OS === "android" ? "android" : "ios", ramGB);
