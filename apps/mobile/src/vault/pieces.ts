import { File } from "expo-file-system";
import type { CatalogModel, Delivery } from "@inborn/core";
import { appendPiece, getPackPath, removePack } from "../../modules/asset-packs";
import { fileSize, modelFile, safeDelete } from "./paths";

export type PlayPack = Extract<Delivery, { kind: "play-asset-pack" }>;
export type Piece = PlayPack & { bytes: number };

/** One pack per shard (Play caps a pack at 1.5 GB, spec §5.1); a single-file model has exactly one. */
export const packsOf = (model: CatalogModel): PlayPack[] => model.delivery.filter((d): d is PlayPack => d.kind === "play-asset-pack");

/** The packs that each hold the next piece of the model's one file, in order; null when every pack holds a whole file. */
export function piecesOf(model: CatalogModel): Piece[] | null {
  const packs = packsOf(model);
  return packs.length && packs.every((p): p is Piece => p.bytes !== undefined) ? packs : null;
}

const unfinished = (model: CatalogModel): File => modelFile(`${model.file}.part`);
/** What the vault itself already holds of a model that comes in pieces. */
export const joinedBytes = (model: CatalogModel): number => (piecesOf(model) ? fileSize(unfinished(model)) : 0);
/** The same and the piece Play brought after it: how far the download got. */
export function begunBytes(model: CatalogModel): number {
  const joined = joinedBytes(model);
  let end = 0;
  for (const piece of piecesOf(model) ?? []) {
    end += piece.bytes;
    if (joined < end) return inPlay(piece) ? end : joined;
  }
  return joined;
}
export const dropJoined = (model: CatalogModel): void => safeDelete(unfinished(model));

/** Where Play put this piece, while it holds it. */
function inPlay(piece: Piece): string | null {
  const dir = getPackPath(piece.pack);
  return dir && new File(`file://${dir}`, piece.file).exists ? `${dir}/${piece.file}` : null;
}

/**
 * Fetches the pieces one at a time and puts each at the end of the model's file, so the phone never holds more than the
 * model and one pack. Play forgets a pack only after its piece is on the disk: whatever stops this, a later call goes on
 * from the last whole piece. Resolves with the file, not yet checked.
 */
export async function joinPieces(model: CatalogModel, pieces: readonly Piece[], deliver: (piece: Piece, before: number) => Promise<void>, progress: (bytes: number) => void, stopped: () => boolean): Promise<string> {
  if (joinedBytes(model) > model.bytes) dropJoined(model);
  const whole = unfinished(model);
  const path = decodeURI(whole.uri).replace(/^file:\/\//, "");
  let start = 0;
  for (const piece of pieces) {
    const end = start + piece.bytes;
    const have = fileSize(whole);
    /* Play still holding the last piece means nobody knows that it reached the disk. */
    if (have < end || (have === end && inPlay(piece))) {
      if (inPlay(piece)) progress(end);
      else {
        progress(start);
        await deliver(piece, start);
      }
      const source = inPlay(piece);
      if (stopped()) throw new Error("canceled");
      if (!source) throw new Error(`pack ${piece.pack} completed but ${piece.file} is missing`);
      const size = await appendPiece(source, path, start);
      if (stopped()) throw new Error("canceled");
      if (size !== end) throw new Error(`${piece.file} is ${size - start} bytes, the catalog says ${piece.bytes}`);
    }
    await removePack(piece.pack).catch((e: unknown) => console.warn(`[vault] removePack ${piece.pack}`, e));
    start = end;
    progress(start);
  }
  if (stopped()) throw new Error("canceled");
  const final = modelFile(model.file);
  safeDelete(final);
  await whole.move(final);
  return modelFile(model.file).uri;
}
