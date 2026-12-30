import { describe, expect, it } from "vitest";
import { nameOfPath, planDrop, type DroppedEntry } from "./dropped";

const PDF = new TextEncoder().encode("%PDF-1.7");
const TEXT = new TextEncoder().encode("hello");
const ZIP = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
/** What the shell hands the planner: a path plus the first bytes it read from disk. */
const drop = (...paths: string[]): DroppedEntry[] =>
  paths.map((path) => {
    const ext = path.toLowerCase().split(".").pop() ?? "";
    if (ext === "pdf") return { path, head: PDF };
    if (ext === "docx" || ext === "xlsx" || ext === "zip" || ext === "key") return { path, head: ZIP };
    return { path, head: TEXT };
  });

const names = (files: { name: string }[]) => files.map((f) => f.name);

describe("desktop document drop (§8.9, F64)", () => {
  it("names a file from either separator, because a Windows path arrives verbatim", () => {
    expect(nameOfPath("/Users/moshe/Desktop/contract.pdf")).toBe("contract.pdf");
    expect(nameOfPath("C:\\Users\\moshe\\Desktop\\contract.pdf")).toBe("contract.pdf");
    expect(nameOfPath("contract.pdf")).toBe("contract.pdf");
  });

  it("takes every supported document, in the order they were dropped; a picture is turned away, because the desktop cannot read one (F343)", () => {
    const plan = planDrop(drop("/a/one.pdf", "/a/two.docx", "/a/three.md", "/a/four.txt", "/a/five.png"));
    expect(names(plan.accept)).toEqual(["one.pdf", "two.docx", "three.md", "four.txt"]);
    expect(plan.rejected).toEqual(["five.png"]);
  });

  it("names what it will not take instead of dropping it silently", () => {
    const plan = planDrop(drop("/a/keynote.key", "/a/notes.pdf", "/a/archive.zip"));
    expect(names(plan.accept)).toEqual(["notes.pdf"]);
    expect(plan.rejected).toEqual(["keynote.key", "archive.zip"]);
  });

  it("a spreadsheet or a web page is a document like any other", () => {
    expect(names(planDrop(drop("/a/budget.xlsx", "/a/page.html")).accept)).toEqual(["budget.xlsx", "page.html"]);
  });

  it("an empty drop is not an error", () => {
    expect(planDrop([])).toEqual({ accept: [], rejected: [] });
  });
});
