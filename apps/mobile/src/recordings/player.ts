import type { PlayerState } from "../../modules/recorder";

export interface NativePlayer {
  /** Null goes on from where the file already is. */
  play(path: string, fromMs: number | null): void;
  pausePlayer(): void;
  seek(ms: number): void;
  setSpeed(rate: number): void;
  closePlayer(): void;
}

export interface PlayerView {
  playing: boolean;
  positionMs: number;
  durationMs: number;
  speed: number;
  failed: boolean;
}

export const SPEEDS = [1, 1.5, 2] as const;

const END_MS = 250;

/** The audio of one item. The file under it may change while it is open: the WAV becomes an .m4a once everything is written out. */
export class ItemPlayer {
  private view: PlayerView = { playing: false, positionMs: 0, durationMs: 0, speed: 1, failed: false };
  private readonly listeners = new Set<() => void>();
  private path: string | null = null;
  private opened: string | null = null;

  constructor(private readonly native: NativePlayer) {}

  readonly subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };

  readonly getState = (): PlayerView => this.view;

  setFile(path: string | null, durationMs: number): void {
    this.path = path;
    if (durationMs !== this.view.durationMs) this.set({ durationMs });
  }

  /** Native events; they carry no path, so a screen listens only while its own player is the open one. */
  heard(e: PlayerState): void {
    if (!this.opened) return;
    if (e.error) {
      this.opened = null;
      this.set({ playing: false, failed: true });
      return;
    }
    this.set({ playing: e.playing, positionMs: e.positionMs, failed: false });
  }

  toggle(): void {
    if (this.view.playing) return this.native.pausePlayer();
    const over = this.view.positionMs >= this.view.durationMs - END_MS;
    this.start(over ? 0 : this.opened === this.path ? null : this.view.positionMs);
  }

  play(fromMs: number): void {
    this.start(fromMs);
  }

  seek(ms: number): void {
    const at = Math.max(0, Math.min(ms, this.view.durationMs));
    this.set({ positionMs: at });
    if (this.opened && this.opened === this.path) this.native.seek(at);
  }

  nextSpeed(): void {
    const speed = SPEEDS[(SPEEDS.indexOf(this.view.speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!;
    this.set({ speed });
    if (this.opened) this.native.setSpeed(speed);
  }

  close(): void {
    if (this.opened) this.native.closePlayer();
    this.opened = null;
    this.set({ playing: false });
  }

  private start(fromMs: number | null): void {
    if (!this.path) return;
    /* The native player keeps the speed of whatever it played last, which may have been another item. */
    if (!this.opened) this.native.setSpeed(this.view.speed);
    this.opened = this.path;
    this.native.play(this.path, fromMs);
    this.set({ playing: true, failed: false, ...(fromMs === null ? {} : { positionMs: fromMs }) });
  }

  private set(change: Partial<PlayerView>): void {
    this.view = { ...this.view, ...change };
    for (const l of [...this.listeners]) l();
  }
}
