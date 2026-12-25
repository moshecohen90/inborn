export interface Page {
  uri: string;
  text: string;
}

/** The pages photographed so far. Their photos exist nowhere else, so they go once the paper is saved or given up, never before. */
export class Pages {
  private kept: Page[] = [];
  private writing = false;

  constructor(private readonly drop: (uri: string) => void) {}

  get count(): number {
    return this.kept.length;
  }

  get last(): Page | undefined {
    return this.kept.at(-1);
  }

  /** While they are being saved nothing joins them: the next page belongs to another paper. */
  get saving(): boolean {
    return this.writing;
  }

  add(page: Page): void {
    this.kept.push(page);
  }

  /** Rejects with every page still here. */
  async save(write: (pages: readonly Page[]) => Promise<void>): Promise<void> {
    if (this.writing || !this.kept.length) return;
    this.writing = true;
    try {
      await write(this.kept);
      this.clear();
    } finally {
      this.writing = false;
    }
  }

  clear(): void {
    for (const p of this.kept) this.drop(p.uri);
    this.kept = [];
  }
}
