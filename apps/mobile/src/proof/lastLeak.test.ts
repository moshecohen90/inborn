import type { Chat, ChatMessage } from "@inborn/core";
import { expect, it } from "vitest";
import { lastLeak } from "./lastLeak";

const chats = (byChat: Record<string, [number, number | undefined][]>) => ({
  listChats: async () => Object.keys(byChat).map((id) => ({ id }) as Chat),
  listMessages: async (id: string) => byChat[id]!.map(([createdAt, sentBytes]) => ({ createdAt, usage: { sentBytes } }) as ChatMessage),
});

it("finds the newest answer during which something was sent", async () => {
  expect(await lastLeak(chats({ a: [[10, 0], [20, 300]], b: [[15, 900], [30, 0]] }))).toEqual({ at: 20, sent: 300 });
});

it("says nothing when every answer sent zero, or was never counted", async () => {
  expect(await lastLeak(chats({ a: [[10, 0], [20, undefined]], b: [] }))).toBeNull();
});
