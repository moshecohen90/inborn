import { Platform } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import type { SharedFile } from "@inborn/core";
import { hasShareTarget, saveToPhone } from "../../modules/share-target";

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

const outgoing = () => new Directory(Paths.cache, "outgoing");
let exports = 0;

const APP = "app";

/** Every export gets a folder of its own: two items can carry one title, and the app that received the first may still be reading it. `owner` is the item it was made of. */
function place(filename: string, owner = APP): File {
  const dir = new Directory(outgoing(), owner, `${Date.now()}-${++exports}`);
  dir.create({ intermediates: true, idempotent: true });
  return new File(dir, filename);
}

function written(file: ShareableFile, owner?: string): File {
  const out = place(file.filename, owner);
  out.write(file.body);
  return out;
}

/** A text of our own as a file, for whatever takes files in. */
export const textFile = (filename: string, body: string): SharedFile => ({ uri: written({ filename, mimeType: "text/plain", body }).uri, name: filename, mimeType: "text/plain", bytes: null });

/** The recording itself, under its title instead of its internal name. */
async function audioCopy(uri: string, title: string, owner?: string): Promise<File> {
  const from = new File(uri);
  const out = place(`${title}${from.extension}`, owner);
  await from.copy(out, { overwrite: true });
  return out;
}

const audioType = (file: File) => (file.extension === ".wav" ? "audio/wav" : "audio/mp4");

const send = (file: File, mimeType: string, dialogTitle: string) => Sharing.shareAsync(file.uri, { mimeType, dialogTitle, UTI: UTI[mimeType] ?? "public.plain-text" });

/** The app that receives a file may read it long after the share sheet closed, so the copies go at the next start, or with the item they were made of. */
export function clearOutgoing(owner?: string): void {
  try {
    const dir = owner ? new Directory(outgoing(), owner) : outgoing();
    if (dir.exists) dir.delete();
  } catch (e: unknown) {
    console.warn("[share] clear", e);
  }
}

/** Hands a generated file to the system share sheet; the file lives in the app cache and never leaves by itself. */
export async function shareFile(file: ShareableFile, dialogTitle: string, owner?: string): Promise<boolean> {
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
  await send(written(file, owner), file.mimeType, dialogTitle);
  return true;
}

export async function shareAudio(uri: string, title: string, dialogTitle: string, owner?: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const out = await audioCopy(uri, title, owner);
  await send(out, audioType(out), dialogTitle);
  return true;
}

/** Android's share sheet has no way to keep a file on the phone, which is how it reaches a computer over a cable. The one of iOS has. */
export const canSave = hasShareTarget;

async function save(out: File, mimeType: string): Promise<boolean> {
  try {
    return await saveToPhone(out.uri, out.name, mimeType);
  } finally {
    const own = out.parentDirectory;
    if (own.exists) own.delete();
  }
}

export const saveFile = async (file: ShareableFile): Promise<boolean> => save(written(file), file.mimeType);

export async function saveAudio(uri: string, title: string): Promise<boolean> {
  const out = await audioCopy(uri, title);
  return save(out, audioType(out));
}
