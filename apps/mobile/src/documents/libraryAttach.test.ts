import { describe, expect, it, vi } from "vitest";

/* The verdict is pure; the module it lives in reaches the picker and the file layer, which do not exist off-device. */
vi.mock("expo-file-system", () => ({ File: { pickFileAsync: () => Promise.resolve({ canceled: true }) } }));
vi.mock("./library", () => ({ FREE_PAGE_CAP: 20 }));
vi.mock("./office", () => ({ PICK_TYPES: [], pickedName: () => "", sniffPicked: () => "pdf" }));
import type { DocumentRecord } from "@inborn/core";
import { attachRowLock, planLibraryAttach } from "./libraryAttach";

const doc = (id: string, kind: DocumentRecord["kind"]): DocumentRecord => ({
  id,
  name: `${id}.${kind}`,
  kind,
  bytes: 1,
  pages: 1,
  addedAt: 0,
  status: "indexed",
  indexedPages: 1,
  chunkCount: 1,
  flaggedLines: 0,
  ocrPages: 0,
});

const library = [doc("a", "pdf"), doc("b", "pdf"), doc("sheet", "xlsx"), doc("page", "html")];

describe("planLibraryAttach (QA F129)", () => {
  it("lets a free chat attach its one document", () => {
    expect(planLibraryAttach("free", library, "a", 0)).toEqual({ kind: "ok" });
  });

  it("stops the second one on free, whatever door it came through", () => {
    /* On the 6T this attached bearings.xlsx AND a 40-page PDF to one free chat and answered from both. */
    expect(planLibraryAttach("free", library, "b", 1)).toEqual({ kind: "paywall", moment: "document" });
  });

  it("an Excel file or a web page attaches like any document, on free too", () => {
    expect(planLibraryAttach("free", library, "sheet", 0)).toEqual({ kind: "ok" });
    expect(planLibraryAttach("free", library, "page", 0)).toEqual({ kind: "ok" });
    expect(planLibraryAttach("free", library, "sheet", 1)).toEqual({ kind: "paywall", moment: "document" });
    expect(planLibraryAttach("pro", library, "sheet", 3)).toEqual({ kind: "ok" });
  });

  it("does not cap pro by count", () => {
    expect(planLibraryAttach("pro", library, "b", 9)).toEqual({ kind: "ok" });
  });

  it("says ok for an id the library no longer has, so a stale row cannot block the chat", () => {
    expect(planLibraryAttach("free", library, "gone", 0)).toEqual({ kind: "ok" });
  });
});

/** F199. The row's lock and the tap ask the same call, so a row never looks open and then refuses. */
describe("F199 · the attach row's lock is the verdict the tap will get", () => {
  it("locks the second file on free with the document moment", () => {
    expect(attachRowLock("free", library, "b", 1, false)).toEqual({ locked: true, moment: "document" });
  });

  it("leaves an allowed row open", () => {
    expect(attachRowLock("free", library, "a", 0, false)).toEqual({ locked: false, moment: null });
    expect(attachRowLock("pro", library, "sheet", 2, false)).toEqual({ locked: false, moment: null });
  });

  it("never locks a row that is already attached: that tap detaches", () => {
    for (const [tier, id, count] of [["free", "sheet", 3], ["free", "b", 2], ["pro", "page", 1]] as const) {
      expect(attachRowLock(tier, library, id, count, true)).toEqual({ locked: false, moment: null });
    }
  });

  it("agrees with the tap on every row, tier and count", () => {
    for (const tier of ["free", "pro"] as const) {
      for (const d of library) {
        for (const count of [0, 1, 2]) {
          const verdict = planLibraryAttach(tier, library, d.id, count);
          expect(attachRowLock(tier, library, d.id, count, false), `${tier}/${d.id}/${count}`).toEqual(
            verdict.kind === "paywall" ? { locked: true, moment: verdict.moment } : { locked: false, moment: null },
          );
        }
      }
    }
  });
});
