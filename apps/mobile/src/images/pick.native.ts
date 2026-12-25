import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { resolveStoredPath } from "@inborn/core";

/** Long edge a photo is read at: enough for the small print on an A4 page, small enough for the text reader's memory. */
const READ_EDGE = 2600;
const JPEG_QUALITY = 0.92;

export type PhotoOutcome = { ok: true; uri: string } | { ok: false; reason: "cancelled" | "permission" | "failed" };

/** A temporary copy turned the right way up and without EXIF: the text readers ignore the rotation a camera only writes as a tag. */
export async function uprightPhoto(uri: string): Promise<string> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const { width, height } = probe;
  probe.release();
  const scale = Math.min(1, READ_EDGE / Math.max(width, height, 1));
  const context = ImageManipulator.manipulate(uri);
  if (scale < 1) context.resize({ width: Math.round(width * scale), height: Math.round(height * scale) });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  rendered.release();
  return saved.uri;
}

/* The picker leaves its own copy in the cache; a photographed paper must not stay behind there. */
function dropPickersCopy(uri: string): void {
  if (!uri.startsWith(Paths.cache.uri)) return;
  const file = new File(uri);
  if (file.exists) file.delete();
}

/** One photo from the camera or the photo library, as a temporary file the caller imports and then deletes. */
export async function pickPhoto(source: "library" | "camera"): Promise<PhotoOutcome> {
  try {
    if (source === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return { ok: false, reason: "permission" };
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return { ok: false, reason: "cancelled" };
    try {
      return { ok: true, uri: await uprightPhoto(asset.uri) };
    } finally {
      dropPickersCopy(asset.uri);
    }
  } catch (e: unknown) {
    console.warn("[images] pick", e);
    return { ok: false, reason: "failed" };
  }
}

/* Older messages hold photos relative to the document directory (QA F11: iOS moves the container on every update). */
export const imageUri = (stored: string): string => resolveStoredPath(stored, Paths.document.uri);
