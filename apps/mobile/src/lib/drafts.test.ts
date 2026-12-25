import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addToDraft, Drafts, drafts } from "./drafts";

const make = () => {
  let n = 0;
  return new Drafts(() => `ram:${++n}`);
};
const typed = (text: string) => ({ text, editing: null });

describe("unsent text in a chat", () => {
  it("is still there after the screen is rebuilt, each chat with its own", () => {
    const d = make();
    d.write("a", typed("The tenant did not"));
    d.write(null, typed("Dear colleague"));
    expect(d.read("a").text).toBe("The tenant did not");
    expect(d.read(null).text).toBe("Dear colleague");
    expect(d.read("b").text).toBe("");
  });

  it("comes back as the same rewrite of the same message", () => {
    const d = make();
    d.write("a", { text: "Rewritten", editing: "m1" });
    expect(d.read("a")).toEqual({ text: "Rewritten", editing: "m1" });
  });

  it("keeps the files of a chat that does not exist yet under one key until it does", () => {
    const d = make();
    const key = d.newChatKey();
    expect(d.newChatKey()).toBe(key);
    d.write(null, typed("half a question"));
    d.created("a");
    expect(d.read("a").text).toBe("half a question");
    expect(d.read(null).text).toBe("");
    expect(d.newChatKey()).not.toBe(key);
  });

  it("New chat starts empty and hands back the files to let go", () => {
    const d = make();
    const key = d.newChatKey();
    d.write(null, typed("about another client"));
    expect(d.forgetNew()).toBe(key);
    expect(d.read(null).text).toBe("");
    expect(d.forgetNew()).toBeNull();
  });

  it("goes with a deleted chat, and all of it with a wipe", () => {
    const d = make();
    d.write("a", typed("one"));
    d.write("b", typed("two"));
    d.forget(["a"]);
    expect(d.read("a").text).toBe("");
    expect(d.read("b").text).toBe("two");
    d.clear();
    expect(d.read("b").text).toBe("");
  });

  it("is added to by shared text, never replaced", () => {
    expect(addToDraft("Is this clause valid? ", "Clause 4.2")).toBe("Is this clause valid?\n\nClause 4.2");
    expect(addToDraft("  ", "Clause 4.2")).toBe("Clause 4.2");
  });

  it("attaches files under a key the library never writes to disk", () => {
    const prefix = /RAM_ATTACH_PREFIX = "(.+)"/.exec(readFileSync(join(__dirname, "../documents/library.ts"), "utf8"))![1]!;
    expect(drafts.newChatKey().startsWith(prefix)).toBe(true);
  });
});

describe("the chat screen", () => {
  const read = (f: string) => readFileSync(join(__dirname, f), "utf8");
  const chat = read("../screens/Chat.tsx");
  const services = read("../services/AppServices.tsx");
  it("starts from the kept draft and writes every change back", () => {
    expect(chat).toContain("useState(kept.text)");
    expect(chat).toContain("drafts.write(chatRef.current, { text: draft, editing: editingId })");
    expect(chat).not.toMatch(/setDraft\((seed\.text|userTurn)\)/);
  });
  it("a wipe and Delete all chats take the drafts with them", () => {
    expect(services.slice(services.indexOf("const wipeAll"))).toContain("drafts.clear()");
    expect(read("../screens/Settings/Storage.tsx")).toMatch(/await store\.deleteChats\(ids\);\s*chatsDeleted\(ids\);/);
  });
});
