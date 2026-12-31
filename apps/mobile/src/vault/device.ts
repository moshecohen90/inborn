import { Platform } from "react-native";
import * as Device from "expo-device";
import { Paths } from "expo-file-system";
import { androidChipName, chipClassFor, ramGBFromBytes, type ChipClass, type DeviceClass, type DeviceProfile } from "@inborn/core";
import { dotProduct, socModel, totalMemoryBytes, usableDiskBytes } from "../../modules/vault-native";
import { DEV_RAM_GB, devBuild } from "./devFlags";

export interface DeviceInfo extends DeviceProfile {
  chip: ChipClass;
  os: "ios" | "android" | "web" | "macos" | "windows";
  chipName: string | null;
}

/** The one RAM reading every screen shares (chat, vault S30): physical bytes, or the dev override, or null on the web. */
export function ramBytes(): number | null {
  /* A QA build on a simulator would otherwise report the Mac's RAM as the phone's (store screenshots, design/store). */
  const override = devBuild() || process.env.EXPO_PUBLIC_QA === "1" ? DEV_RAM_GB : NaN;
  if (Number.isFinite(override) && override > 0) return override * 1024 ** 3;
  return totalMemoryBytes();
}

/** Marketing SoC name on Android (Build.SOC_MODEL or the model code); null elsewhere or when unknown. */
export const chipName = (): string | null => (Platform.OS === "android" ? androidChipName(socModel(), Device.modelName) : null);

/** Whether language models run slowly on this phone's processor. */
export const writesSlowly = (): boolean => Platform.OS === "android" && !dotProduct();

const os = (): DeviceInfo["os"] => (Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web");

function deviceClass(): DeviceClass {
  if (Platform.OS === "ios") return Platform.isPad ? "tablet" : "phone";
  if (Platform.OS === "android") return "phone";
  return "desktop";
}

/** Reads once per launch; RAM is the only number §6.3 needs. `EXPO_PUBLIC_DEV_RAM_GB` fakes a device class in dev builds. */
export function readDevice(pro = false): DeviceInfo {
  const bytes = ramBytes();
  const ramGB = ramGBFromBytes(bytes) ?? 8;
  const cls = deviceClass();
  const platform = os();
  const chip = chipName();
  return { ramGB, deviceClass: cls, pro, os: platform, chipName: chip, chip: chipClassFor({ os: platform, ramGB, appleSilicon: platform === "macos", chipName: chip }) };
}

export function freeDiskBytes(): number {
  /* Web has no real filesystem (availableDiskSpace reads 0); OPFS quota is handled by its own door, so free space never gates the web chat (QA R4-F13). */
  if (Platform.OS === "web") return Number.MAX_SAFE_INTEGER;
  try {
    const bytes = usableDiskBytes() ?? Paths.availableDiskSpace;
    return typeof bytes === "number" && Number.isFinite(bytes) ? bytes : Number.MAX_SAFE_INTEGER;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}
