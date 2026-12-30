import { Directory, File, Paths } from "expo-file-system";
import { excludeFromBackup } from "../../modules/vault-native";
import { clearOutgoing } from "../lib/share";
import { fileSize, safeDelete } from "../vault/paths";
import type { RecordingFiles } from "./service";

/** Beside the models: private to the app and out of every backup, since a backup would leave the phone. */
function folder(): Directory {
  const dir = new Directory(Paths.document, "recordings");
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
    excludeFromBackup(dir.uri);
  }
  return dir;
}

const kept = (name: string) => new File(folder(), name);
const scratch = (name: string) => new File(Paths.cache, name);

export const recordingFiles: RecordingFiles = {
  path: (name) => kept(name).uri,
  temp: (name) => scratch(name).uri,
  size: (name) => fileSize(kept(name)),
  exists: (name) => kept(name).exists,
  adopt: (uri, name) => new File(uri).copy(kept(name)),
  remove: (name) => safeDelete(kept(name)),
  removeTemp: (name) => safeDelete(scratch(name)),
  dropShared: clearOutgoing,
  names: () => folder().list().map((e) => e.name),
  tempNames: () => new Directory(Paths.cache).list().map((e) => e.name),
  madeAt: (name) => kept(name).modificationTime ?? undefined,
};
