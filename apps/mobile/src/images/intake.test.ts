import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { composerCanSend, flushQueued, planSend } from "./intake";

describe("F350 · a turn never leaves while a photo is being prepared", () => {
  it("the send is held from the moment the picker opens until the photo is attached", () => {
    expect(planSend({ text: "What does it say?", preparing: 1, busy: false, modelReady: true })).toBe("queue");
    expect(planSend({ text: "What does it say?", preparing: 0, busy: false, modelReady: true })).toBe("now");
    const chat = readFileSync(join(__dirname, "../screens/Chat.tsx"), "utf8");
    const attach = chat.slice(chat.indexOf("const attachPhoto = "), chat.indexOf("const addPhoto = "));
    expect(attach.indexOf("setPreparingPhotos((n) => n + 1)")).toBeLessThan(attach.indexOf("await pickPhoto(source)"));
    expect(attach).toMatch(/finally \{\s*setPreparingPhotos\(\(n\) => n - 1\);/);
  });

  it("busy, disabled and an empty draft still hold the send as before", () => {
    expect(composerCanSend({ text: "", busy: false })).toBe(false);
    expect(composerCanSend({ text: "  ", busy: false })).toBe(false);
    expect(composerCanSend({ text: "hi", busy: true })).toBe(false);
    expect(composerCanSend({ text: "hi", busy: false, disabled: true })).toBe(false);
  });
});

/* Founder, 8.10: on first open Send would not take his message for ~10 s while the model loaded, and nothing said why. */
describe("Send while the model loads: queued, never refused", () => {
  const loading = { busy: false, modelReady: false, preparing: 0 };
  it("the Send button takes a typed message while the model is still loading", () => {
    expect(composerCanSend({ text: "Hi", busy: false })).toBe(true);
    expect(planSend({ text: "Hi", ...loading })).toBe("queue");
  });
  it("sends at once when the model is ready, and does nothing for an empty draft or a streaming reply", () => {
    expect(planSend({ text: "Hi", busy: false, modelReady: true, preparing: 0 })).toBe("now");
    expect(planSend({ text: " ", ...loading })).toBe("none");
    expect(planSend({ text: "Hi", ...loading, busy: true })).toBe("none");
  });
  it("a queued message leaves the moment the model is ready, not before", () => {
    expect(flushQueued({ queued: true, text: "Hi", ...loading })).toBe("wait");
    expect(flushQueued({ queued: true, text: "Hi", ...loading, modelReady: true })).toBe("send");
  });
  it("waits for a photo still being prepared and for a reply still streaming", () => {
    expect(flushQueued({ queued: true, text: "Hi", busy: false, modelReady: true, preparing: 1 })).toBe("wait");
    expect(flushQueued({ queued: true, text: "Hi", busy: true, modelReady: true, preparing: 0 })).toBe("wait");
  });
  it("emptying the composer withdraws the queued send; nothing queued never sends", () => {
    expect(flushQueued({ queued: true, text: "", ...loading, modelReady: true })).toBe("drop");
    expect(flushQueued({ queued: false, text: "Hi", ...loading, modelReady: true })).toBe("wait");
  });
});
