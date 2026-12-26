import { CLOSED_MESSAGE, DRAIN_TIMEOUT_MS, isDeadHandleError, type CloseReport, type ReopeningHandle } from "./reopen";

/**
 * One connection, one task at a time. SQLite's transaction belongs to the connection: a statement sent beside an open
 * transaction joins it, and is lost with it when it rolls back.
 */
export class InTurn<T> {
  private last: Promise<unknown> = Promise.resolve();
  private over = false;

  constructor(private readonly handle: ReopeningHandle<T>) {}

  run<R>(task: (db: T) => Promise<R>, isDead: (e: unknown) => boolean = isDeadHandleError): Promise<R> {
    if (this.over) return Promise.reject(new Error(CLOSED_MESSAGE));
    const mine = this.last.then(() => this.handle.run(task, isDead));
    this.last = mine.catch(() => undefined);
    return mine;
  }

  /** What was asked for before the close still runs; a statement that hangs is not waited for longer than the drain. */
  async close(drainTimeoutMs = DRAIN_TIMEOUT_MS): Promise<CloseReport> {
    this.over = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([this.last, new Promise((r) => (timer = setTimeout(r, drainTimeoutMs)))]);
    clearTimeout(timer);
    return this.handle.close(drainTimeoutMs);
  }
}
