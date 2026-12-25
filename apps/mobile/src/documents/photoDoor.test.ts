import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { kindOf } from "@inborn/core";
import { runPick, type PickDeps } from "./pickPlan";
import { planDrop } from "./dropped";

/**
 * F343, the file door. A picture is a picture through every door, whatever its name says: read as text where the
 * device can read one, refused with a reason where it cannot, never stored as a document nobody can search.
 */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PDF = new TextEncoder().encode("%PDF-1.7\n");

const deps = (name: string, head: Uint8Array, readsPhotos: boolean) => {
  const imported: string[] = [];
  const d: PickDeps = {
    choose: async () => ({ uri: `file:///Documents/${name}`, name, text: async () => "" }),
    nameOf: (f) => f.name,
    kindOf: (_uri, n) => kindOf(n, head),
    readsPhotos,
    importFile: async (_uri, n) => {
      imported.push(n);
      return { id: `id-${n}`, status: "indexed" };
    },
  };
  return { d, imported };
};

describe("F343 · a picture through the file door", () => {
  it("a picked JPEG is read like any document on a phone", async () => {
    const { d, imported } = deps("IMG_1234.jpg", JPEG, true);
    await expect(runPick("pro", 0, d)).resolves.toEqual({ kind: "imported", id: "id-IMG_1234.jpg" });
    expect(imported).toEqual(["IMG_1234.jpg"]);
  });

  it("the magic bytes decide, not the name: a JPEG called 'scan' is refused where nothing can read it", async () => {
    const { d, imported } = deps("scan", JPEG, false);
    await expect(runPick("pro", 0, d)).resolves.toEqual({ kind: "error", error: "unsupported" });
    expect(imported).toEqual([]);
  });

  it("the complement: a PDF still goes into the library everywhere", async () => {
    const { d, imported } = deps("report.pdf", PDF, false);
    await expect(runPick("pro", 0, d)).resolves.toEqual({ kind: "imported", id: "id-report.pdf" });
    expect(imported).toEqual(["report.pdf"]);
  });

  it("a picture dropped on the desktop window is turned away by name, a PDF is not", () => {
    const plan = planDrop([{ path: "/tmp/door.jpg", head: JPEG }, { path: "/tmp/report.pdf", head: PDF }], "pro");
    expect(plan.rejected).toEqual([{ name: "door.jpg", reason: "unsupported" }]);
    expect(plan.accept.map((f) => f.name)).toEqual(["report.pdf"]);
  });

  it("the camera and photo rows show only where a photo can be read, and pass the same free limit as a file", () => {
    const chat = readFileSync(join(__dirname, "../screens/Chat.tsx"), "utf8");
    expect(chat).toContain("{...(readsPhotos() ? { onPhoto: addPhoto } : {})}");
    const door = chat.slice(chat.indexOf("const addPhoto = "), chat.indexOf("const micPhase"));
    expect(door.indexOf('fileIntake(tier, docs.documents.length).kind === "paywall"')).toBeGreaterThan(0);
    expect(door.indexOf('fileIntake(')).toBeLessThan(door.indexOf("attachPhoto(source)"));
    const docsScreen = readFileSync(join(__dirname, "../screens/documents/DocumentsScreen.tsx"), "utf8");
    expect(docsScreen).toContain('if (kind === "image" && !readsPhotos()) return setToast(t("documents.error.unsupported"))');
  });
});
