import { afterEach, describe, expect, it } from "vitest";
import { MIGRATIONS, SCHEMA_VERSION, SQL } from "../src/storage/schema";
import { describeChatRepositoryContract } from "./chatRepositoryContract";
import { installFakeTauri } from "./sqljsTauri";

/* The desktop repository speaks the same SQL as the phones' SQLCipher one; sql.js stands in for the Rust side. */
const realNow = Date.now;
let current: Awaited<ReturnType<typeof installFakeTauri>> | null = null;
afterEach(() => {
  Date.now = realNow;
  current?.uninstall();
  current = null;
});

describeChatRepositoryContract("TauriChatRepository (sql.js)", async ({ now }) => {
  current?.uninstall();
  current = await installFakeTauri();
  Date.now = now;
  const { TauriChatRepository } = await import("../src/adapters/tauri");
  return TauriChatRepository.open();
});

describe("desktop migrations", () => {
  it("brings a v2 database to v3 without touching its rows and stamps user_version", async () => {
    current = await installFakeTauri();
    const { db } = current;
    for (const m of MIGRATIONS.filter((m) => m.version <= 2)) db.exec(`${m.sql}\nPRAGMA user_version = ${m.version};`);
    db.run("INSERT INTO chats (id, title, created_at, updated_at, model_id) VALUES ('c1', 'old', 1, 1, 'instant')");
    db.run("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ('m1', 'c1', 'assistant', 'before v3', 2)");
    const { migrateDesktop, TauriChatRepository } = await import("../src/adapters/tauri");
    expect(await migrateDesktop()).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(5);
    expect(db.exec("PRAGMA user_version")[0]?.values[0]?.[0]).toBe(5);
    expect(db.exec("PRAGMA table_info(messages)")[0]?.values.map((r) => r[1])).toEqual(expect.arrayContaining(["citations_json", "images_json"]));
    const repo = await TauriChatRepository.open();
    const [old] = await repo.listMessages("c1");
    expect(old).toMatchObject({ id: "m1", content: "before v3" });
    expect(old?.citations).toBeUndefined();
    const fresh = await repo.appendMessage({ chatId: "c1", role: "assistant", content: "after [1]", citations: [{ n: 1, docId: "d", docName: "a.pdf", kind: "pdf", page: 1, chunkId: "k", snippet: "s" }] });
    expect((await repo.listMessages("c1"))[1]?.citations).toEqual(fresh.citations);
    expect(await migrateDesktop()).toBe(5);
  });

  it("v4 → v5 adds advice_snoozed as a nullable column: old chats read without it, Not now writes and clears it", async () => {
    current = await installFakeTauri();
    const { db } = current;
    for (const m of MIGRATIONS.filter((m) => m.version <= 4)) db.exec(`${m.sql}\nPRAGMA user_version = ${m.version};`);
    db.run("INSERT INTO chats (id, title, created_at, updated_at, model_id, summary) VALUES ('c1', 'old', 1, 1, 'instant', 'kept')");
    const { migrateDesktop, TauriChatRepository } = await import("../src/adapters/tauri");
    expect(await migrateDesktop()).toBe(5);
    expect(db.exec("PRAGMA table_info(chats)")[0]?.values.map((r) => r[1])).toContain("advice_snoozed");
    expect(db.exec("SELECT advice_snoozed FROM chats WHERE id = 'c1'")[0]?.values[0]?.[0]).toBeNull();
    const repo = await TauriChatRepository.open();
    expect(await repo.getChat("c1")).toMatchObject({ title: "old", summary: "kept" });
    expect((await repo.getChat("c1"))?.adviceSnoozed).toBeUndefined();
    await repo.updateChat("c1", { adviceSnoozed: ["instant>fast|lang:he|"] });
    expect(db.exec("SELECT advice_snoozed FROM chats WHERE id = 'c1'")[0]?.values[0]?.[0]).toBe('["instant>fast|lang:he|"]');
    expect((await repo.getChat("c1"))?.adviceSnoozed).toEqual(["instant>fast|lang:he|"]);
    await repo.updateChat("c1", { adviceSnoozed: null });
    expect(db.exec("SELECT advice_snoozed FROM chats WHERE id = 'c1'")[0]?.values[0]?.[0]).toBeNull();
    expect(await migrateDesktop()).toBe(5);
  });

  it("a phone coming from 1.0.0 keeps every chat, also the ones in a folder, archived or written with a persona", async () => {
    current = await installFakeTauri();
    const { db } = current;
    for (const m of MIGRATIONS) db.exec(`${m.sql}\nPRAGMA user_version = ${m.version};`);
    db.run("INSERT INTO folders (id, name, created_at) VALUES ('f1', 'Clients', 1)");
    db.run("INSERT INTO personas (id, name, icon, system_prompt, created_at, updated_at) VALUES ('p1', 'Editor', 'pen', 'Write short.', 1, 1)");
    db.run("INSERT INTO memory (id, content, source_chat_id, created_at) VALUES ('k1', 'Works in Leeds', 'c1', 1)");
    db.run("INSERT INTO chats (id, title, created_at, updated_at, model_id) VALUES ('c0', 'plain', 1, 9, 'instant')");
    db.run(
      "INSERT INTO chats (id, title, created_at, updated_at, model_id, persona_id, pinned, folder_id, archived, system_prompt, thinking) VALUES ('c1', 'filed', 2, 5, 'sharp', 'p1', 1, 'f1', 1, 'Answer in German.', 1)",
    );
    db.run(
      `INSERT INTO messages (id, chat_id, role, content, reasoning, reasoning_ms, created_at, citations_json) VALUES ('m1', 'c1', 'assistant', 'Two months [1].', 'thinking', 900, 3, '[{"n":1,"docId":"d","docName":"lease.pdf","kind":"pdf","page":4,"chunkId":"k","snippet":"two months"}]')`,
    );
    const { TauriChatRepository } = await import("../src/adapters/tauri");
    const repo = await TauriChatRepository.open();
    expect((await repo.listChats()).map((c) => c.title)).toEqual(["plain", "filed"]);
    const [kept] = await repo.listMessages("c1");
    expect(kept).toMatchObject({ content: "Two months [1].", citations: [{ docName: "lease.pdf", page: 4 }] });
    await repo.appendMessage({ chatId: "c1", role: "user", content: "And the deposit?" });
    expect((await repo.listChats())[0]?.title).toBe("filed");
    expect(db.exec(SQL.listMemory)[0]?.values.flat()).toContain("Works in Leeds");
    expect(db.exec(SQL.listPersonas)[0]?.values.flat()).toEqual(expect.arrayContaining(["Editor", "Write short."]));
  });
});

describe("desktop with an empty model vault", () => {
  it("still gets an engine, so the first launch is not a blank window", async () => {
    current = await installFakeTauri();
    const { tauriEngine } = await import("../src/adapters/tauri");
    expect(tauriEngine()?.model.id).toBe("null");
  });
});
