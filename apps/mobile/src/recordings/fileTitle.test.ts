import { describe, expect, it } from "vitest";
import { fileTitle } from "./fileTitle";

const kept = (name: string) => fileTitle(name)?.titleSource === "user";

describe("the title a file brings with it", () => {
  it("keeps a name somebody chose, without its extension and underscores", () => {
    expect(fileTitle("Harbour_lease  draft 2.docx")).toEqual({ title: "Harbour lease draft 2", titleSource: "user" });
    expect(["Befund Schulter Weber.pdf", "賃貸借契約書.pdf", "임대차 계약서 초안.docx", "Müller ./. Schmidt.pdf"].map(kept)).toEqual([true, true, true, true]);
  });
  it("lets the notes replace a name a device gave", () => {
    const given = ["IMG_2041.JPG", "PXL_20261225_101500.jpg", "Scan 3.pdf", "New Recording 12.m4a", "Neue Aufnahme 4.m4a", "PTT-20261201-WA0004.opus", "新規録音 5.m4a", "음성 메모 001.m4a", "錄音檔案 3.m4a", "Contract.pdf", "a3f9c1d2.pdf"];
    expect(given.filter(kept)).toEqual([]);
    expect(fileTitle("IMG_2041.JPG")?.title).toBe("IMG 2041");
  });
  it("has nothing to say without a name", () => {
    expect(fileTitle("")).toBeNull();
    expect(fileTitle("_.pdf")).toBeNull();
  });
});
