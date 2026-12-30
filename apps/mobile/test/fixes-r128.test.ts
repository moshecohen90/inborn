import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { dismissAfterSend } from "../src/lib/keyboardDismiss";

const read = (rel: string) => readFileSync(join(__dirname, rel), "utf8");
const chat = read("../src/screens/Chat.tsx");

describe("round 128 · the keyboard", () => {
  it("the message field is editable while the model loads, and Send takes the message into a queue (founder, 8.10)", () => {
    const composer = read("../src/components/chat/Composer.tsx");
    expect(composer).not.toMatch(/editable=/);
    expect(composer).toContain("const canSend = composerCanSend({ text: value, busy, disabled });");
    expect(chat).toContain('disabled={status.kind === "error" || noModel}');
    expect(chat).toContain('t(queued ? "chat.queued" : "chat.loading"');
  });

  it("after a send the on-screen keyboard goes away", () => {
    const kb = { isVisible: vi.fn(() => true), dismiss: vi.fn() };
    dismissAfterSend("ios", kb);
    dismissAfterSend("android", kb);
    expect(kb.dismiss).toHaveBeenCalledTimes(2);
  });

  it("a browser and a hardware keyboard keep their focus", () => {
    const web = { isVisible: vi.fn(() => true), dismiss: vi.fn() };
    dismissAfterSend("web", web);
    expect(web.dismiss).not.toHaveBeenCalled();
    const hardware = { isVisible: vi.fn(() => false), dismiss: vi.fn() };
    dismissAfterSend("ios", hardware);
    expect(hardware.dismiss).not.toHaveBeenCalled();
  });

  it("every turn that starts an answer dismisses (send, regenerate, Continue, quick actions); a refused send never reaches it", () => {
    const gen = chat.slice(chat.indexOf("const generate = async ("), chat.indexOf("const ac = new AbortController();"));
    expect(gen).toContain("dismissAfterSend(Platform.OS, Keyboard);");
    const quick = chat.slice(chat.indexOf("const runQuick = ("), chat.indexOf("const closeQuick = () => {"));
    expect(quick).toContain("dismissAfterSend(Platform.OS, Keyboard);");
    const submit = chat.slice(chat.indexOf("const submit = async (input: string) => {"), chat.indexOf("const send ="));
    expect(submit).not.toContain("dismiss");
    expect(chat.match(/dismissAfterSend\(/g)).toHaveLength(2);
  });
});
