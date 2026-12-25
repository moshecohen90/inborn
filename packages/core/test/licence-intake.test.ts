import { describe, expect, it } from "vitest";
import { fileIntake } from "../src/licence";
import { parseSharePayload } from "../src/chat/shareTarget";
import { kindOf, pickedFileName } from "../src/rag/extract/sniff";

/**
 * One gate for every door into the library. The share target used to import straight into `library.importFile`,
 * so a Free user could attach ten files (QA F72).
 */
describe("fileIntake", () => {
  it("Free gets exactly one attachment", () => {
    expect(fileIntake("free", 0)).toEqual({ kind: "ok" });
    expect(fileIntake("free", 1)).toEqual({ kind: "paywall", moment: "document" });
  });
  it("Pro lifts the file cap", () => {
    expect(fileIntake("pro", 99)).toEqual({ kind: "ok" });
  });
});

/** The payload shapes `parseSharePayload` really produces, named and sniffed the way the app does it. */
describe("a shared-in file meets the same gate as a picked one", () => {
  const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const kindOfShared = (raw: unknown) => {
    const payload = parseSharePayload(raw);
    if (payload?.kind !== "files") throw new Error("not a file share");
    const f = payload.files[0]!;
    return kindOf(pickedFileName({ uriName: f.name, displayName: f.name, mimeType: f.mimeType, head: new Uint8Array() }), new Uint8Array());
  };

  it("a shared spreadsheet keeps its format, with or without an extension", () => {
    expect(kindOfShared({ kind: "files", files: [{ uri: "file:///cache/shared/q3.xlsx", name: "q3.xlsx", mimeType: xlsxType, bytes: 900 }] })).toBe("xlsx");
    expect(kindOfShared({ type: "file", text: null, files: [{ path: "file:///g/blob", fileName: "blob", mimeType: xlsxType, size: "900" }] })).toBe("xlsx");
  });
});
