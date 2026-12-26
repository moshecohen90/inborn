import { describe, expect, it } from "vitest";
import { oneAtATime } from "./oneAtATime";

describe("oneAtATime", () => {
  it("a double tap runs the work once, and the next tap after it runs again", async () => {
    const once = oneAtATime();
    let runs = 0;
    let finish = () => {};
    const work = () => {
      runs++;
      return new Promise<void>((done) => (finish = done));
    };
    const first = once(work);
    await once(work);
    expect(runs).toBe(1);
    finish();
    await first;
    void once(work);
    expect(runs).toBe(2);
  });

  it("work that failed does not block the next try", async () => {
    const once = oneAtATime();
    await expect(once(() => Promise.reject(new Error("no")))).rejects.toThrow("no");
    let ran = false;
    await once(async () => void (ran = true));
    expect(ran).toBe(true);
  });
});
