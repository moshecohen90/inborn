import { Linking, Platform } from "react-native";
import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Device from "expo-device";
import { buildHash } from "./appInfo";

const SUPPORT = "support@inbornapp.com";

export interface EngineFacts {
  engineId: string;
  modelId: string;
  storageKind: string;
}

/** The version and build numbers About prints and a problem report carries. */
export const appVersion = (): { version: string; build: string } => ({
  version: Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "0.0.1",
  build: Application.nativeBuildVersion ?? "web",
});

/** Opens a mail to support with the device and engine in it, never a chat (spec §10.9 #59). */
export function reportProblem({ engineId, modelId, storageKind }: EngineFacts): void {
  const { version, build } = appVersion();
  const diagnostics = [
    `Inborn ${version} (${build}) ${buildHash()}`,
    `${Platform.OS} ${Device.osVersion ?? ""} · ${Device.modelName ?? ""}`,
    `engine ${engineId} · model ${modelId} · storage ${storageKind}`,
  ].join("\n");
  void Linking.openURL(`mailto:${SUPPORT}?subject=${encodeURIComponent("Inborn: problem report")}&body=${encodeURIComponent(`${diagnostics}\n\n`)}`);
}
