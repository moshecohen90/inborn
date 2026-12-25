import { Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

export interface ShareableFile {
  filename: string;
  mimeType: string;
  body: string | Uint8Array;
}

const UTI: Record<string, string> = {
  "application/json": "public.json",
  "text/html": "public.html",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "org.openxmlformats.wordprocessingml.document",
  "audio/mp4": "public.mpeg-4-audio",
  "audio/wav": "com.microsoft.waveform-audio",
};

const send = (uri: string, mimeType: string, dialogTitle: string) => Sharing.shareAsync(uri, { mimeType, dialogTitle, UTI: UTI[mimeType] ?? "public.plain-text" });

/** Hands a generated file to the system share sheet; the file lives in the app cache and never leaves by itself. */
export async function shareFile(file: ShareableFile, dialogTitle: string): Promise<boolean> {
  if (Platform.OS === "web") {
    const doc = (globalThis as { document?: Document }).document;
    if (!doc) return false;
    const url = URL.createObjectURL(new Blob([file.body as BlobPart], { type: file.mimeType }));
    const a = doc.createElement("a");
    a.href = url;
    a.download = file.filename;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  }
  if (!(await Sharing.isAvailableAsync())) return false;
  const out = new File(Paths.cache, file.filename);
  out.write(file.body);
  await send(out.uri, file.mimeType, dialogTitle);
  return true;
}

/** The recording itself, under its title instead of its internal name. */
export async function shareAudio(uri: string, title: string, dialogTitle: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const from = new File(uri);
  const out = new File(Paths.cache, `${title}${from.extension}`);
  await from.copy(out, { overwrite: true });
  await send(out.uri, from.extension === ".wav" ? "audio/wav" : "audio/mp4", dialogTitle);
  return true;
}
