import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(join(__dirname, "..", rel), "utf8");

/* A Modal is a native window of its own, above any view the app draws, the lock included. */
describe("no modal stands above the lock or the privacy cover", () => {
  it("AppModal is down while held, and draws the cover over its own content", () => {
    const src = read("components/shell/AppModal.tsx");
    expect(src).toContain("const visible = open && !held;");
    expect(src).toMatch(/<Modal [^>]*\{\.\.\.props\} visible=\{visible\}/);
    expect(src).toMatch(/<\/SheetDrafts\.Provider>\s*\{cover\}\s*<\/Modal>/);
  });

  it("every screen is inside the guard, and only the lock with its own sheets is outside it", () => {
    const src = read("app/_layout.tsx");
    const end = src.indexOf("</ModalGuardContext.Provider>");
    for (const inside of ["{stack}", "<CommandPalette ", "<DeviceExplainSheet />", "<Banners />"]) expect(src.lastIndexOf(inside), inside).toBeLessThan(end);
    expect(src.indexOf("<LockScreen />")).toBeGreaterThan(end);
  });

  it("what another app shares in goes through the gate, which the lock holds shut", () => {
    const src = read("app/_layout.tsx");
    expect(src).toContain("useShareTarget(gate.arrive)");
    expect(src).toContain("gate.setOpen(!lock.locked && !lock.covered)");
  });

  it("text typed in a held sheet comes back with it", () => {
    expect(read("components/shell/RenameField.tsx")).toContain("useState(() => drafts?.get(draft) ?? value)");
  });
});
