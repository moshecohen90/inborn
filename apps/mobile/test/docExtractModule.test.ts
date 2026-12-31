import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isScan } from "../modules/doc-extract";

vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));

const source = (path: string) => readFileSync(join(__dirname, "../modules/doc-extract", path), "utf8");
const kotlin = (name: string) => source(`android/src/main/java/com/inbornapp/docextract/${name}.kt`);

const page = (text: string, imageShare: number) => ({ text, needsOcr: !text.trim(), imageShare });
const PRINTED = "The tenant shall pay the rent on the first day of every month. ".repeat(30);

describe("which pages are read as a picture", () => {
  it("a scan stays a scan when a page number or a fax line is printed on it", () => {
    expect(isScan(page("Page 3 of 12", 1))).toBe(true);
    expect(isScan(page("26/12/2026 09:14 FROM: 02-5551234 TO: 03-5559876 P. 004/011", 0.94))).toBe(true);
  });

  it("a page without any text is one, whatever is known about its pictures", () => {
    expect(isScan(page(" \n", 0))).toBe(true);
  });

  it("a printed page is not, with a letterhead or over a background picture", () => {
    expect(isScan(page(PRINTED, 0.1))).toBe(false);
    expect(isScan(page(PRINTED, 1))).toBe(false);
  });

  it("the short last page of a letter is not", () => {
    expect(isScan(page("Sincerely,", 0.02))).toBe(false);
  });
});

describe("what both platforms report", () => {
  it("the share of the page its pictures cover", () => {
    expect(kotlin("DocExtractModule")).toContain('"imageShare" to page.imageShare');
    expect(source("ios/DocExtractModule.swift")).toContain('"imageShare": page.pageRef.map(PageImages.share) ?? 0');
  });

  it("the form fields of a page, and a form only Adobe can show", () => {
    expect(kotlin("DocExtractModule")).toContain('"form" to form');
    expect(source("ios/DocExtractModule.swift")).toContain('read["form"] =');
    for (const native of [kotlin("DocExtractModule"), source("ios/DocExtractModule.swift")]) expect(native).toContain("ERR_XFA");
  });

  it("never the text of a password field", () => {
    expect(kotlin("FormFields")).toContain("PASSWORD");
    expect(source("ios/FormFields.swift")).toContain("password");
  });

  it("a file is locked only when it asks for a password to open", () => {
    expect(kotlin("DocExtractModule")).toContain("InvalidPasswordException");
    expect(kotlin("DocExtractModule")).not.toContain("isEncrypted");
    expect(source("ios/DocExtractModule.swift")).toContain("if doc.isLocked {");
    expect(source("ios/DocExtractModule.swift")).not.toContain("isEncrypted");
  });
});
