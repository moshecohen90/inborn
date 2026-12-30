import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "../src");
const source = (p: string) => readFileSync(join(SRC, p), "utf8");
const en = JSON.parse(readFileSync(join(__dirname, "../../../packages/i18n/locales/en.json"), "utf8")) as Record<string, string>;

describe("F215 · the chat row's action menu is reachable without a touch gesture", () => {
  const src = source("screens/Chats.tsx");
  const row = /const renderRow = \(item: Chat\) => \{[\s\S]*?\n {2}\};/.exec(src)?.[0] ?? "";

  it("the row exposes a long-press accessibility action", () => {
    expect(row, "renderRow must be found").toContain("testID={`chat-row-${item.id}`}");
    expect(row).toContain('accessibilityActions=');
    expect(row).toMatch(/name: "longpress"/);
  });

  it("that action opens the same menu the touch gesture opens", () => {
    expect(row).toContain('if (e.nativeEvent.actionName === "longpress") openMenu();');
    expect(row).toContain("onLongPress={openMenu}");
  });

  it("the action carries a translated label", () => {
    expect(row).toContain('t("chats.more")');
    expect(en["chats.more"]).toBe("More actions");
  });
});
