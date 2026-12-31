import { Platform } from "react-native";
import { offeredOn, type AndroidPhone, type CatalogModel } from "@inborn/core";

export const offeredHere = (model: CatalogModel, phone: AndroidPhone): boolean => offeredOn(model, Platform.OS === "web" ? "web" : Platform.OS === "android" ? "android" : "ios", phone);
