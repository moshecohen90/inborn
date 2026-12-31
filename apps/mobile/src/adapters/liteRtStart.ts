import { liteRtLm, type NativeLiteRtLm } from "../../modules/litert-lm";

/** Models whose file is made for Google's engine; every other one is a GGUF. */
export const forLiteRt = (uri: string): boolean => uri.endsWith(".litertlm");

export const fileName = (uri: string): string => uri.slice(uri.lastIndexOf("/") + 1);

type Notes = Pick<NativeLiteRtLm, "version" | "phone" | "pid" | "recall" | "remember" | "exitReason">;

interface Known {
  /** Another system build or another engine starts afresh. */
  phone: string;
  version: string;
  gpu: boolean;
  /** The graphics chip has written an answer here before. */
  proven: boolean;
  /** The run of the app that was inside the graphics chip when this was written. */
  busy: number | null;
  /** The most context the chip is asked for, once it had no memory for more. */
  most?: number;
}

/* android.app.ApplicationExitInfo */
const EXIT = { self: 1, crashedInNativeCode: 5, hung: 6, userRequested: 10, userStopped: 11, packageStateChange: 15, packageUpdated: 16 };
const INNOCENT = new Set([EXIT.self, EXIT.userRequested, EXIT.userStopped, EXIT.packageStateChange, EXIT.packageUpdated]);

/**
 * Which processor a model starts on: the graphics chip until it fails once on this phone. A crash leaves no time to say so,
 * so the chip is noted as busy before each call, and the next run of the app asks Android how the one before it ended.
 */
export class LiteRtStart {
  private known: Known;
  private readonly key: string;

  constructor(
    private readonly notes: Notes,
    file: string,
  ) {
    this.key = `start:${file}`;
    this.known = this.recall();
    const { busy, proven } = this.known;
    if (busy === null || busy === notes.pid) return;
    const why = notes.exitReason(busy);
    /* Before it wrote its first word even running out of memory counts; later only what the chip itself can have done. */
    const guilty = why === null || (proven ? why === EXIT.crashedInNativeCode || why === EXIT.hung : !INNOCENT.has(why));
    this.write({ busy: null, ...(guilty ? { gpu: false } : {}) });
  }

  get gpu(): boolean {
    return this.known.gpu;
  }

  get proven(): boolean {
    return this.known.proven;
  }

  /** Call before anything that runs on the chip, and `rest` once it is over. */
  enter(): void {
    if (this.known.gpu) this.write({ busy: this.notes.pid });
  }

  rest(wrote = false): void {
    if (this.known.gpu) this.write({ busy: null, proven: this.known.proven || wrote });
  }

  fits(nCtx: number): number {
    return this.known.gpu ? Math.min(nCtx, this.known.most ?? nCtx) : nCtx;
  }

  tooMuch(most: number): void {
    this.write({ most, busy: null });
  }

  failed(): void {
    this.write({ gpu: false, busy: null });
  }

  private recall(): Known {
    const { phone, version } = this.notes;
    try {
      const was = JSON.parse(this.notes.recall(this.key) ?? "null") as Known | null;
      if (was?.phone === phone && was.version === version) return was;
    } catch {
      /* Unreadable is the same as unknown. */
    }
    return { phone, version, gpu: true, proven: false, busy: null };
  }

  private write(change: Partial<Known>): void {
    this.known = { ...this.known, ...change };
    this.notes.remember(this.key, JSON.stringify(this.known));
  }
}

/** Whether this model runs on the phone's graphics chip, as far as is known before it is started. */
export const onGraphicsChip = (uri: string): boolean => !!liteRtLm && forLiteRt(uri) && new LiteRtStart(liteRtLm, fileName(uri)).gpu;
