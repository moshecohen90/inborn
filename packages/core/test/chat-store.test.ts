import { describe, expect, it } from "vitest";
import { ChatStore, InMemoryChatRepository, type NewChat, type NewMessage } from "../src/index";

/** Persistent side that records what it is asked to write. */
class RecordingRepository extends InMemoryChatRepository {
  readonly created: NewChat[] = [];
  readonly appended: NewMessage[] = [];
  override createChat(input: NewChat) {
    this.created.push(input);
    return super.createChat(input);
  }
  override appendMessage(input: NewMessage) {
    this.appended.push(input);
    return super.appendMessage(input);
  }
}

const setup = () => {
  const persistent = new RecordingRepository();
  return { persistent, store: new ChatStore(persistent) };
};

describe("ChatStore", () => {
  it("writes chats and messages straight to the persistent repository", async () => {
    const { persistent, store } = setup();
    const chat = await store.createChat({ modelId: "instant", title: "lease" });
    await store.appendMessage({ chatId: chat.id, role: "user", content: "hello" });
    expect(persistent.created).toEqual([{ modelId: "instant", title: "lease" }]);
    expect(persistent.appended).toHaveLength(1);
    expect((await store.listMessages(chat.id)).map((m) => m.content)).toEqual(["hello"]);
    expect((await store.search("lease")).map((h) => h.chatId)).toEqual([chat.id]);
  });

  it("routes rename and delete", async () => {
    const { persistent, store } = setup();
    const a = await store.createChat({ modelId: "instant", title: "a" });
    const b = await store.createChat({ modelId: "instant", title: "b" });
    await store.renameChat(a.id, "renamed");
    expect((await persistent.getChat(a.id))?.title).toBe("renamed");
    await store.deleteChat(b.id);
    expect((await store.listChats()).map((c) => c.id)).toEqual([a.id]);
  });
});
