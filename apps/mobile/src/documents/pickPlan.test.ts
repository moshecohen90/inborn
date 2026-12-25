import { describe, expect, it } from "vitest";
import type { DocumentRecord } from "@inborn/core";
import { runPick, type PickDeps } from "./pickPlan";
import type { ChosenFile } from "./chooseFile";

/**
 * F197. "Add a file" was two copies of the same twelve lines, one per platform, guarded by a test that compared
 * exported symbol names. These run the sequence instead.
 */
const file = (name: string): ChosenFile => ({ uri: `blob:${name}`, name, text: async () => "" });

const deps = ({ picked, status, nameOf, readsPhotos = true }: { picked?: ChosenFile | null; status?: DocumentRecord["status"]; nameOf?: PickDeps["nameOf"]; readsPhotos?: boolean } = {}) => {
  const calls = { imported: [] as string[] };
  const d: PickDeps = {
    choose: async () => (picked === undefined ? file("report.pdf") : picked),
    nameOf: nameOf ?? ((f) => f.name),
    kindOf: (_uri, name) => (name.endsWith(".xlsx") ? "xlsx" : name.endsWith(".jpg") ? "image" : "pdf"),
    readsPhotos,
    importFile: async (_uri, name) => {
      calls.imported.push(name);
      return { id: `id-${name}`, status: status ?? "indexed", error: status === "failed" ? "corrupt" : undefined };
    },
  };
  return { d, calls };
};

describe("F197 · one pick sequence for every platform", () => {
  it("imports the picked file and hands back its id", async () => {
    const { d, calls } = deps();
    await expect(runPick(d)).resolves.toEqual({ kind: "imported", id: "id-report.pdf" });
    expect(calls.imported).toEqual(["report.pdf"]);
  });

  it("imports a spreadsheet like any other file", async () => {
    const { d } = deps({ picked: file("books.xlsx") });
    await expect(runPick(d)).resolves.toEqual({ kind: "imported", id: "id-books.xlsx" });
  });

  it("reports a cancel as a cancel, not an error", async () => {
    const { d, calls } = deps({ picked: null });
    await expect(runPick(d)).resolves.toEqual({ kind: "cancelled" });
    expect(calls.imported).toEqual([]);
  });

  it("turns a failed or empty import into the error the sheet shows", async () => {
    await expect(runPick(deps({ status: "failed" }).d)).resolves.toEqual({ kind: "error", error: "corrupt" });
    await expect(runPick(deps({ status: "empty" }).d)).resolves.toEqual({ kind: "error", error: "empty" });
  });

  it("reads a picture like any document on a phone, and turns it away where nothing can read it", async () => {
    const phone = deps({ picked: file("receipt.jpg") });
    await expect(runPick(phone.d)).resolves.toEqual({ kind: "imported", id: "id-receipt.jpg" });
    const browser = deps({ picked: file("receipt.jpg"), readsPhotos: false });
    await expect(runPick(browser.d)).resolves.toEqual({ kind: "error", error: "unsupported" });
    expect(browser.calls.imported).toEqual([]);
  });

  it("asks for the file's real name, not the URI's last segment", async () => {
    const { d, calls } = deps({ picked: { uri: "content://downloads/document:1000000028", name: "document:1000000028", text: async () => "" }, nameOf: () => "accounts.xlsx" });
    await expect(runPick(d)).resolves.toMatchObject({ kind: "imported" });
    expect(calls.imported).toEqual(["accounts.xlsx"]);
  });
});
