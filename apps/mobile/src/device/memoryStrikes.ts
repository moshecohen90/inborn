/** Memory warnings for the device guard (§6.5 memory row): the policy's stop and unload answer each warning once, not every evaluation while its status holds. */
export class MemoryStrikes {
  private seen = 0;
  private handled = 0;

  warn(): void {
    this.seen++;
  }

  /** Whether the stop and unload for the current memory status are still owed. */
  due(): boolean {
    return this.handled !== this.seen;
  }

  acted(): void {
    this.handled = this.seen;
  }
}
