import { kindOf, pickedFileName, type DocKind } from "@inborn/core";
import { contentMeta } from "../../modules/share-target";
import { readHead } from "./files";
import { PICK_TYPES } from "./pickTypes";

export { PICK_TYPES };

/** Everything that can become an item: a recording, a film with speech, a photo, a document. */
export const ITEM_TYPES = ["audio/*", "video/*", "image/*", ...PICK_TYPES];

const SOUND = /\.(m4a|mp3|wav|aac|ogg|oga|opus|flac|amr|3gpp?|wma|aiff?|caf|mp4|m4v|mov|mkv|webm)$/i;

/** Sound to listen to rather than a page to read, by its name or by what the app it comes from says it is. */
export function isSound(uri: string, name: string, mimeType = contentMeta(uri)?.mimeType): boolean {
  return SOUND.test(name) || /^(audio|video)\/|^application\/ogg$/.test(mimeType ?? "");
}

/** Kind of a picked file before it is copied in. */
export function sniffPicked(uri: string, name: string): DocKind {
  return kindOf(name, readHead(uri, 64));
}

/**
 * The picked file's real name (QA F3): Android's SAF picker returns a content:// URI whose last segment is an id
 * ("document:1000000028"), so the provider is asked for the display name and MIME type; the magic bytes are the last resort.
 */
export function pickedName(uri: string, uriName: string | undefined): string {
  const meta = contentMeta(uri);
  return pickedFileName({ uriName: uriName ?? "", displayName: meta?.name, mimeType: meta?.mimeType, head: readHead(uri, 64) });
}

/**
 * The name of a file another app shared in (§7.7). The sender supplies the name and the MIME type instead of a content
 * provider; without an extension `.xlsx` and `.docx` are the same zip header and the file would read as unknown (QA F72).
 */
export function sharedName(uri: string, name: string, mimeType?: string | null): string {
  return pickedFileName({ uriName: name, displayName: name, mimeType, head: readHead(uri, 64) });
}
