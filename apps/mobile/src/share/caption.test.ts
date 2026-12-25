import { expect, it } from "vitest";
import type { SharePayload } from "@inborn/core";
import { captionOf } from "./caption";

const shared = (text: string | undefined, name = "lease.pdf"): SharePayload => ({ kind: "files", files: [{ uri: "content://1", name, mimeType: "application/pdf", bytes: 10 }], text });

it("what was written beside a shared file is kept word for word", () => {
  const text = "Tenant pays 4,200, not 4,000.\nPlease check clause 7 before we meet on Thursday morning.";
  const caption = captionOf(shared(text));
  expect(caption?.body).toBe(text);
  expect(caption?.filename).toBe("Tenant pays 4,200, not 4,000. Please check.txt");
});

it("nothing to keep: no text, no words in it, or only the file's own name", () => {
  expect(captionOf(shared(undefined))).toBeNull();
  expect(captionOf(shared("👍"))).toBeNull();
  expect(captionOf(shared("Harbour lease.pdf", "Harbour lease.pdf"))).toBeNull();
  expect(captionOf(shared("Harbour lease", "Harbour lease.pdf"))).toBeNull();
  expect(captionOf({ kind: "text", text: "Only a text, which goes to the chat" })).toBeNull();
});

it("the name has nothing a file system refuses", () => {
  expect(captionOf(shared('a/b\\c: "d" <e>? minutes of the meeting'))?.filename).toBe("a b c d e minutes of the meeting.txt");
});

it("names it in any script, and in words too long to break", () => {
  expect(captionOf(shared("請在星期四之前檢查第七條"))?.filename).toBe("請在星期四之前檢查第七條.txt");
  expect(captionOf(shared("x".repeat(90)))?.filename).toBe(`${"x".repeat(48)}.txt`);
});
