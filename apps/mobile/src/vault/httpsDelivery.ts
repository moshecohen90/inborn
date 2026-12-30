import { AppState, Platform } from "react-native";
import { DownloadTask, File, type DownloadPauseState, type DownloadTaskOptions } from "expo-file-system";
import { ALLOWED_MODEL_HOSTS, httpsUrl, isNoSpaceError, modelParts, requestBytes, resumePlan, shouldWait, type CatalogModel, type InstallEvent, type ModelPart } from "@inborn/core";
import type { DeliveryContext, DeliveryPlan, ModelDelivery } from "./delivery";
import { DEV_MODEL_HOST, devBuild } from "./devFlags";
import { recordTransfer } from "../proof/transfers";
import { fileSize, modelFile, partialFile, safeDelete } from "./paths";
import { CONNECTION_LOST, FETCH_FAILED, NOT_CONNECTED, dropOnSimulatedOffline, simulatedOffline } from "./devOffline";

/* Dev bundles may also talk to the local stand-in (scripts/serve-models.mjs); store bundles never (spec §5.1). */
export const DEV_MODEL_HOSTS: readonly string[] = devBuild() ? ["127.0.0.1", "localhost", "10.0.2.2", ...(DEV_MODEL_HOST ? [DEV_MODEL_HOST] : [])] : [];
export const allowedHosts = (): readonly string[] => [...ALLOWED_MODEL_HOSTS, ...DEV_MODEL_HOSTS];

const hostOf = (url: string): string => new URL(url).hostname;

type SavedDownload = DownloadPauseState & { etag?: string; bytes?: number };

export class NoSpaceError extends Error {
  constructor() {
    super("no-space");
  }
}

export class PausedError extends Error {
  constructor() {
    super("paused");
  }
}

/**
 * nsurlsessiond paces a store app's background-session download at ~0.09 MB/s even with the app on screen (F370:
 * iPhone 13 Pro and simulator alike, ~40 MB/s in-process), so iOS downloads in the app's own session.
 */
export const DOWNLOAD_SESSION = Platform.OS === "ios" ? "foreground" : "background";

/** How often a parked download looks at the network again; short enough that a Wi-Fi join is not felt as a stall. */
export const WIFI_POLL_MS = 5_000;

/**
 * Resumable HTTPS delivery for iOS, desktop and the web (spec §5.4, §10.1 #2). Pause/resume uses the platform's
 * resume data and survives a restart through the vault record; after a dropped connection Android continues from
 * the bytes on disk (Range). iOS parks the transfer with its resume data when the app leaves the screen and
 * continues from it on return, since an in-process session cannot run while the app is suspended.
 */
export class HttpsDelivery implements ModelDelivery {
  private tasks = new Map<string, DownloadTask>();
  /** Models parked on the Wi-Fi rule: the value wakes the wait early (a cancel, or a pause the user asked for). */
  private waiting = new Map<string, () => void>();
  private stopped = new Set<string>();

  constructor(
    private readonly ctx: DeliveryContext,
    private readonly wifiPollMs: number = WIFI_POLL_MS,
  ) {}

  private url(model: CatalogModel, part?: ModelPart): string | null {
    const url = httpsUrl(this.ctx.manifest, model, part);
    return url && allowedHosts().includes(hostOf(url)) ? url : null;
  }

  plan(model: CatalogModel): DeliveryPlan | null {
    const url = this.url(model);
    if (!url || Platform.OS === "web") return null;
    return { via: "https", origin: hostOf(url), host: hostOf(url), bytes: model.bytes };
  }

  locate(model: CatalogModel): string | null {
    const all = modelParts(model).every((p) => modelFile(p.file).exists);
    return all ? modelFile(model.file).uri : null;
  }

  held(model: CatalogModel): number {
    return modelParts(model).reduce((sum, p) => sum + (fileSize(modelFile(p.file)) || fileSize(partialFile(p.file))), 0);
  }

  /** Shards download one after another; progress is cumulative so the card shows one bar for the whole model. */
  async deliver(model: CatalogModel, emit: (e: InstallEvent) => void): Promise<string> {
    let done = 0;
    for (const shard of modelParts(model)) {
      const final = modelFile(shard.file);
      if (final.exists && fileSize(final) === shard.bytes) {
        done += shard.bytes;
        continue;
      }
      await this.deliverPart(model, shard, emit, (bytes) => emit({ type: "progress", bytes: done + bytes, total: model.bytes }));
      done += shard.bytes;
    }
    return modelFile(model.file).uri;
  }

  private async deliverPart(model: CatalogModel, shard: ModelPart, emit: (e: InstallEvent) => void, progress: (bytes: number) => void): Promise<void> {
    const url = this.url(model, shard);
    if (!url) throw new Error(`no allowed https delivery for ${model.id}`);
    /* The whole model decides, or its small part would go over the data plan. */
    await this.waitForPath(model, model.bytes, emit);
    const part = partialFile(shard.file);
    /* Every byte already here (a verify that failed after the transfer, QA F20): rename, never fetch from 0 again. */
    if (fileSize(part) === shard.bytes) {
      this.ctx.saveDownload(model.id, null);
      await this.finish(shard, part);
      return;
    }
    const saved = this.ctx.savedDownload(model.id) as SavedDownload | undefined;
    let written = 0;
    const opts: DownloadTaskOptions = {
      sessionType: DOWNLOAD_SESSION,
      onProgress: ({ bytesWritten }) => {
        written = bytesWritten;
        progress(bytesWritten);
      },
    };
    await this.untilOnScreen(model.id);
    let task = await this.taskFor(model, shard, url, part, saved, opts);
    this.tasks.set(model.id, task);
    const before = fileSize(part);
    try {
      for (;;) {
        const park = this.parkOn(task);
        const drop = dropOnSimulatedOffline(task);
        let result: Awaited<ReturnType<DownloadTask["downloadAsync"]>>;
        try {
          if (simulatedOffline()) throw new Error(NOT_CONNECTED);
          result = task.state === "paused" ? await task.resumeAsync() : await task.downloadAsync();
        } catch (e: unknown) {
          throw drop.dropped() ? new Error(CONNECTION_LOST) : e;
        } finally {
          park.stop();
          drop.stop();
        }
        if (result) break;
        const last = this.ctx.savedDownload(model.id) as SavedDownload | undefined;
        /* iOS keeps the bytes in its own file until the end, so the count is the only trace of them after a restart. */
        const state: SavedDownload = { ...last, ...task.savable(), bytes: written || last?.bytes };
        this.ctx.saveDownload(model.id, state);
        const why = park.reason();
        if (!why) throw new PausedError();
        if (why === "network") await this.waitForPath(model, model.bytes, emit);
        else await this.untilOnScreen(model.id);
        task = DownloadTask.fromSavable({ ...state, fileUri: part.uri }, opts);
        this.tasks.set(model.id, task);
        emit({ type: "resumed", at: Date.now() });
      }
      this.ctx.saveDownload(model.id, null);
      await this.finish(shard, part);
    } catch (e: unknown) {
      /* A full disk is a pause with a reason: the part and the resume state stay so "Try again" continues from the same byte (QA R4-F14). */
      if (isNoSpaceError(e)) {
        try {
          this.ctx.saveDownload(model.id, { ...(this.ctx.savedDownload(model.id) as SavedDownload | undefined), ...task.savable() });
        } catch {
          /* the record is best effort on a disk this full */
        }
        throw new NoSpaceError();
      }
      throw e;
    } finally {
      this.tasks.delete(model.id);
      /* S50 honesty: what this request moved, whether it finished, paused or failed. */
      recordTransfer({ host: hostOf(url), bytesOut: requestBytes(url), bytesIn: Math.max(0, written - before), purpose: "model" });
    }
  }

  /**
   * Pauses the running leg with its resume data when the path goes (Airplane Mode), so it continues from the same byte
   * once the connection is back; and, on iOS only, when the app goes to the background, where an in-process session
   * would stall.
   */
  private parkOn(task: DownloadTask): { reason: () => "leave" | "network" | null; stop: () => void } {
    let reason: "leave" | "network" | null = null;
    const park = (why: "leave" | "network"): void => {
      if (reason || task.state !== "active") return;
      reason = why;
      void task.pauseAsync().catch(() => undefined);
    };
    const sub =
      DOWNLOAD_SESSION === "foreground"
        ? AppState.addEventListener("change", (next) => {
            if (next === "background") park("leave");
          })
        : null;
    const unwatch = this.ctx.onNetworkChange?.((kind) => {
      if (kind === "none") park("network");
    });
    return {
      reason: () => reason,
      stop: () => {
        sub?.remove();
        unwatch?.();
      },
    };
  }

  /** iOS only: a parked or not-yet-started download waits for the screen; Pause and Cancel end the wait. */
  private async untilOnScreen(id: string): Promise<void> {
    if (DOWNLOAD_SESSION !== "foreground") return;
    while (AppState.currentState === "background") {
      await new Promise<void>((resolve) => {
        const done = (): void => {
          sub.remove();
          this.waiting.delete(id);
          resolve();
        };
        const sub = AppState.addEventListener("change", (next) => {
          if (next !== "background") done();
        });
        this.waiting.set(id, done);
      });
      if (this.stopped.delete(id)) throw new PausedError();
    }
  }

  private async taskFor(model: CatalogModel, shard: ModelPart, url: string, part: File, saved: SavedDownload | undefined, opts: DownloadTaskOptions): Promise<DownloadTask> {
    /* The saved state carries an absolute file URI; iOS moves the container on every update, so the part's current URI replaces it (QA F12). */
    if (saved?.url === url && saved.resumeData) return DownloadTask.fromSavable({ ...saved, fileUri: part.uri }, opts);
    const have = fileSize(part);
    const head = await this.head(url);
    if (head.total && head.total !== shard.bytes) throw new Error(`size mismatch: ${hostOf(url)} says ${head.total} bytes, catalog ${shard.bytes}`);
    const plan = resumePlan(have > 0 && saved?.url === url ? { url, bytes: have, etag: saved.etag, total: shard.bytes } : null, head);
    /* Android's native task appends from the byte offset; iOS has no byte-offset resume, only its own resume data. */
    if (plan.action === "resume" && plan.start > 0 && Platform.OS === "android") {
      return DownloadTask.fromSavable({ url, fileUri: part.uri, isDirectory: false, resumeData: String(plan.start) }, opts);
    }
    safeDelete(part);
    this.ctx.saveDownload(model.id, { url, fileUri: part.uri, isDirectory: false, etag: head.etag });
    return File.createDownloadTask(url, part, opts);
  }

  /**
   * §10.1 #4: a model over 100 MB does not spend the user's data plan. The card says "Waiting for Wi-Fi" and the
   * bytes wait, here rather than in Play's downloader, so iOS and the desktop honour the switch Android already did.
   * No path at all is its own wait (round 130): the card says the download starts by itself once there is one.
   */
  private async waitForPath(model: CatalogModel, bytes: number, emit: (e: InstallEvent) => void): Promise<void> {
    let announced: InstallEvent["type"] | null = null;
    for (;;) {
      const kind = await this.ctx.network();
      if (!shouldWait(bytes, kind, this.ctx.wifiOnly())) return;
      const event = kind === "none" ? "waiting-for-network" : "waiting-for-wifi";
      if (event !== announced) {
        announced = event;
        emit({ type: event });
      }
      let wake = (): void => undefined;
      const slept = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, this.wifiPollMs);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.waiting.set(model.id, wake);
      const unwatch = this.ctx.onNetworkChange?.(() => wake());
      try {
        await slept;
      } finally {
        this.waiting.delete(model.id);
        unwatch?.();
      }
      /* Cancel and pause both leave the queue through the same door: nothing was written, so there is nothing to keep. */
      if (this.stopped.delete(model.id)) throw new PausedError();
    }
  }

  /** Real size from a HEAD before anything is written (spec S30 edge cases). */
  private async head(url: string): Promise<{ total: number; etag?: string; acceptRanges: boolean }> {
    if (simulatedOffline()) throw new TypeError(FETCH_FAILED);
    const r = await fetch(url, { method: "HEAD" });
    recordTransfer({ host: hostOf(url), bytesOut: requestBytes(url, "HEAD"), bytesIn: 0, purpose: "model" });
    if (!r.ok) throw new Error(`HEAD ${r.status} from ${hostOf(url)}`);
    return { total: Number(r.headers.get("content-length") ?? 0), etag: r.headers.get("etag") ?? undefined, acceptRanges: r.headers.get("accept-ranges") === "bytes" };
  }

  /** Bytes are complete: rename .part into place; the caller hashes it (spec §5.4) before it is "ready". */
  private async finish(shard: ModelPart, part: File): Promise<void> {
    const final = modelFile(shard.file);
    safeDelete(final);
    /* SDK 57 File.move() is a promise; hashing before it settles read ENOENT on a busy disk (QA O10). */
    await part.move(final);
  }

  async pause(model: CatalogModel): Promise<void> {
    this.stopWaiting(model.id);
    const t = this.tasks.get(model.id);
    if (t?.state === "active") await t.pauseAsync();
  }

  private stopWaiting(id: string): void {
    const wake = this.waiting.get(id);
    if (!wake) return;
    this.stopped.add(id);
    wake();
  }

  async cancel(model: CatalogModel): Promise<void> {
    this.stopWaiting(model.id);
    const t = this.tasks.get(model.id);
    if (t) {
      t.cancel();
      this.tasks.delete(model.id);
    }
    /* A finished part of a model that is not whole has no row to delete it from. */
    const whole = this.locate(model) !== null;
    for (const shard of modelParts(model)) {
      safeDelete(partialFile(shard.file));
      if (!whole) safeDelete(modelFile(shard.file));
    }
    this.ctx.saveDownload(model.id, null);
  }

  async remove(model: CatalogModel): Promise<void> {
    await this.cancel(model);
    for (const shard of modelParts(model)) safeDelete(modelFile(shard.file));
  }
}
