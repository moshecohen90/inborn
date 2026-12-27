import { describe, expect, it } from "vitest";
import { InTurn } from "./inTurn";
import { ReopeningDatabase } from "./reopeningDb";
import { CLOSED_MESSAGE, ReopeningHandle } from "./reopen";

const tick = () => new Promise((r) => setTimeout(r, 0));

/** What SQLite does with one connection: a rollback takes with it every write made since BEGIN, whoever sent it. */
const connection = () => {
  let kept: string[] = [];
  let open: string[] | null = null;
  const write = async (sql: string) => {
    await tick();
    if (sql === "BEGIN") open = [];
    else if (sql === "COMMIT") [kept, open] = [[...kept, ...(open ?? [])], null];
    else if (sql === "ROLLBACK") open = null;
    else (open ?? kept).push(sql);
  };
  return { rows: () => kept, db: { execAsync: write, runAsync: write, closeAsync: async () => undefined } };
};

describe("one statement at a time on a connection", () => {
  it("runs tasks in the order they were asked for, and goes on after one that failed", async () => {
    const turn = new InTurn(new ReopeningHandle(0, async () => 0));
    const seen: number[] = [];
    const slow = turn.run(async () => {
      await tick();
      seen.push(1);
    });
    const failed = turn.run(async () => Promise.reject(new Error("no")));
    const after = turn.run(async () => void seen.push(2));
    await expect(failed).rejects.toThrow("no");
    await Promise.all([slow, after]);
    expect(seen).toEqual([1, 2]);
  });

  it("a write sent while a transaction is open survives that transaction's rollback", async () => {
    const c = connection();
    const db = new ReopeningDatabase(c.db as never, async () => c.db as never);
    const rolledBack = db.withTransactionAsync(async (raw) => {
      await raw.runAsync("half");
      throw new Error("disk full");
    });
    const beside = db.runAsync("an answer");
    await expect(rolledBack).rejects.toThrow("disk full");
    await beside;
    expect(c.rows()).toEqual(["an answer"]);
  });

  it("closing waits for what was already asked for, and refuses what comes later", async () => {
    const c = connection();
    const db = new ReopeningDatabase(c.db as never, async () => c.db as never);
    const first = db.runAsync("one");
    const second = db.runAsync("two");
    const closing = db.closeAsync();
    await expect(db.runAsync("late")).rejects.toThrow(CLOSED_MESSAGE);
    await Promise.all([first, second, closing]);
    expect(c.rows()).toEqual(["one", "two"]);
  });

  it("a statement that never answers does not hold the close forever", async () => {
    let closed = false;
    const turn = new InTurn(new ReopeningHandle(0, async () => 0, undefined, async () => void (closed = true)));
    void turn.run(() => new Promise(() => undefined));
    expect(await turn.close(10)).toEqual({ waitedFor: 1, drained: false });
    expect(closed).toBe(true);
  });
});
