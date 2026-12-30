import type { DocKind, DocumentRecord } from "@inborn/core";
import type { ChosenFile } from "./chooseFile";
import type { PickOutcome } from "./pickOutcome";

/** What the pick needs from the platform: the chooser, the real name behind the URI, the kind, and the import. */
export interface PickDeps {
  choose(): Promise<ChosenFile | null>;
  nameOf(file: ChosenFile): string;
  kindOf(uri: string, name: string): DocKind;
  /** This platform has text recognition, so a picture is a document like any other. */
  readsPhotos: boolean;
  importFile(uri: string, name: string): Promise<Pick<DocumentRecord, "id" | "status" | "error">>;
}

/** The order the "Add a file" door runs in, once for every platform; the platforms differ only in `chooseFile`. */
export async function runPick(deps: PickDeps): Promise<PickOutcome> {
  const file = await deps.choose();
  if (!file) return { kind: "cancelled" };
  const name = deps.nameOf(file);
  if (!deps.readsPhotos && deps.kindOf(file.uri, name) === "image") return { kind: "error", error: "unsupported" };
  const doc = await deps.importFile(file.uri, name);
  if (doc.status === "failed" || doc.status === "empty") return { kind: "error", error: doc.error ?? doc.status };
  return { kind: "imported", id: doc.id };
}
