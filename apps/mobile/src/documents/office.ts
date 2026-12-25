import { kindOf, pickedFileName, type DocKind } from "@inborn/core";
import { contentMeta } from "../../modules/share-target";
import { readHead } from "./files";

export { PICK_TYPES } from "./pickTypes";

/** Kind of a picked file before it is copied in, so a picture never enters the document index. */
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
