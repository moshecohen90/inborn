import { Directory, File, FileMode, Paths } from "expo-file-system";
import { MAX_DOCUMENT_BYTES, newId, resolveStoredPath, toStoredPath } from "@inborn/core";
import { fileSha256 } from "../vault/hash";

const DOCUMENTS_DIR = "documents";

/** The app's own copies of imported documents (spec §5.3: "a copy of the document in the app directory"). */
export function documentsDir(): Directory {
  const dir = new Directory(Paths.document, DOCUMENTS_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function bytesUnder(dir: Directory): number {
  let n = 0;
  for (const entry of dir.list()) n += entry instanceof Directory ? bytesUnder(entry) : (entry.size ?? 0);
  return n;
}

/** What the library's copies take on disk; their passages and vectors live in the SQLCipher file, counted with the chats. */
export function storedBytes(): number {
  const dir = new Directory(Paths.document, DOCUMENTS_DIR);
  try {
    return dir.exists ? bytesUnder(dir) : 0;
  } catch {
    return 0;
  }
}

/* iOS moves the data container on every update (QA F11): records keep paths relative to the document directory and resolve them here. */
const root = (): string => Paths.document.uri;
export const resolveDocUri = (stored: string): string => resolveStoredPath(stored, root());
export const storedDocPath = (uri: string): string => toStoredPath(uri, root());
const fileOf = (uri: string): File => new File(resolveDocUri(uri));

function headOf(f: File, n: number): Uint8Array {
  const handle = f.open(FileMode.ReadOnly);
  try {
    return handle.readBytes(n);
  } finally {
    handle.close();
  }
}

export function readHead(uri: string, n = 16): Uint8Array {
  try {
    const f = fileOf(uri);
    if (!uri.startsWith("content:")) return headOf(f, n);
    if ((f.size ?? 0) > MAX_DOCUMENT_BYTES) return new Uint8Array();
    /* expo-file-system refuses a handle on an address another app shared, and can only copy it. */
    const copy = new File(tempCopy(uri, ""));
    try {
      return headOf(copy, n);
    } finally {
      copy.delete();
    }
  } catch {
    return new Uint8Array();
  }
}

export async function readBytes(uri: string): Promise<Uint8Array> {
  return fileOf(uri).bytes();
}

export function sizeOf(uri: string): number {
  try {
    const f = fileOf(uri);
    return f.exists ? (f.size ?? 0) : 0;
  } catch {
    return 0;
  }
}

/** True when nothing can be opened at this location, which `sizeOf` reports as the same 0 an empty file gives. */
export function missingSource(uri: string): boolean {
  if (!uri) return true;
  try {
    return !fileOf(uri).exists;
  } catch {
    return true;
  }
}

/** Copies the picked file into the library as `<id>.<ext>` and returns its stored (root-relative) location. */
export function copyIntoLibrary(sourceUri: string, id: string, name: string): string {
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")).toLowerCase() : "";
  const dest = new File(documentsDir(), `${id}${ext}`);
  if (dest.exists) dest.delete();
  fileOf(sourceUri).copySync(dest);
  return storedDocPath(dest.uri);
}

/** A picked file under a name of our own, for readers that cannot open another app's address. The caller deletes it. */
export function tempCopy(uri: string, name: string): string {
  const ext = /\.[a-z0-9]{2,5}$/i.exec(name)?.[0].toLowerCase() ?? "";
  const dest = new File(Paths.cache, `${newId()}${ext}`);
  fileOf(uri).copySync(dest);
  return dest.uri;
}

export const sha256Of = (uri: string): Promise<string> => fileSha256(fileOf(uri));

export function deleteFile(uri: string | undefined): void {
  if (!uri) return;
  try {
    const f = fileOf(uri);
    if (f.exists) f.delete();
  } catch (e: unknown) {
    console.warn("[documents] delete", e);
  }
}

/** Dev proofs push fixtures into the document directory; this resolves a bare file name there. */
export const devFileUri = (name: string): string => new File(Paths.document, name).uri;

/** The copy is on disk when `copyIntoLibrary` returns; only the browser writes it later. */
export const whenStored = (_uri: string): Promise<boolean> => Promise.resolve(true);

/** The documents directory is the record of what is held; only the browser has to learn it at start. */
export async function restoreFiles(_keep: ReadonlySet<string>): Promise<void> {
  /* 1.0.0 left copies here: of incognito chats after a crash, and of every file another app shared in. */
  for (const name of ["incognito", "shared"]) {
    try {
      const dir = new Directory(Paths.cache, name);
      if (dir.exists) dir.delete();
    } catch (e: unknown) {
      console.warn("[documents] old copies", name, e);
    }
  }
}

export const forgetFiles = (): void => undefined;
