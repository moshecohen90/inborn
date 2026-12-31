import { unzipSync } from "fflate";
import { ExtractError } from "../types";

/** The text of an ordinary book is under 10 MB; a small file that unpacks to more than this is built to fill the memory. */
export const MAX_UNPACKED_BYTES = 128 * 1024 * 1024;

/** The wanted parts of an Office file. Each part is measured by its declared size, which is also all fflate allocates for it. */
export function unzipParts(bytes: Uint8Array, wanted: (name: string) => boolean): Record<string, Uint8Array> {
  let total = 0;
  try {
    return unzipSync(bytes, {
      filter: (f) => {
        if (!wanted(f.name)) return false;
        total += f.originalSize;
        if (total > MAX_UNPACKED_BYTES) throw new ExtractError("too-large", "unpacks to more than the app can hold");
        return true;
      },
    });
  } catch (e: unknown) {
    if (e instanceof ExtractError) throw e;
    throw new ExtractError("corrupt", e instanceof Error ? e.message : "not a zip");
  }
}
