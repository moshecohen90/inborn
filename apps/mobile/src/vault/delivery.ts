import type { CatalogManifest, CatalogModel, DeliverySource, InstallEvent, NetworkKind } from "@inborn/core";

/** What the vault tells the user before a single byte moves (spec §5.1: "exactly which host and why"). */
export interface DeliveryPlan {
  via: DeliverySource;
  /** Human-readable origin: "Google Play", "models.inbornapp.com", "this app". */
  origin: string;
  host?: string;
  bytes: number;
}

/** One interface per platform (spec §5.4 "the same manifest describes every path"). Events feed the install reducer. */
/** `silent`: no tap asked for this request, so it may rebind bytes on the phone but never download or show a store dialog. */
export interface DeliverOptions {
  silent?: boolean;
}

export interface ModelDelivery {
  /** Null when this platform cannot deliver the model (sideloaded Android, web). */
  plan(model: CatalogModel): DeliveryPlan | null;
  /** False once the platform's store itself is out of reach (Play not bound on this device); absent = always reachable. */
  reachable?(): boolean;
  /** Starts (or resumes) delivery; resolves with the local file path once bytes are complete, before hashing. */
  deliver(model: CatalogModel, emit: (e: InstallEvent) => void, opts?: DeliverOptions): Promise<string>;
  /** True only when the store already holds every byte of the model on this device, so asking for it again downloads nothing. */
  heldOnDevice?(model: CatalogModel): Promise<boolean>;
  /** Moves a model the store delivered and still holds into the app's own files; null when there is nothing to move. */
  adopt?(model: CatalogModel): Promise<string | null>;
  /** Called once the model at `path` verified: the store may drop its own hold on the bytes. */
  release?(model: CatalogModel, path: string): Promise<void>;
  /**
   * Packs the store put on the phone that no tap asked for: cancelled and taken out of the store, never adopted. `sweep`
   * also forgets the packs the store does not show right now, so its record of this device is clean. Resolves with the
   * names dropped. `requested` holds the pack names a record of this vault asked for.
   */
  dropUnrequested?(requested: ReadonlySet<string>, sweep: boolean): Promise<string[]>;
  pause(model: CatalogModel): Promise<void>;
  cancel(model: CatalogModel): Promise<void>;
  /** Removes the delivered bytes (pack or file). */
  remove(model: CatalogModel): Promise<void>;
  /** Where the delivered file is right now, if it is (used by the boot scan). */
  locate(model: CatalogModel): string | null;
  /** Bytes of this model already on the phone, whole parts and a broken-off one: only the rest needs room. */
  held?(model: CatalogModel): number;
  /** Bytes of a model that comes in pieces and was not finished; the next deliver() goes on after them. */
  begun?(model: CatalogModel): number;
}

export interface DeliveryContext {
  manifest: CatalogManifest;
  wifiOnly: () => boolean;
  /** The path the next byte would take; the Wi-Fi-only rule of §10.1 #4 is decided against this, not against a guess. */
  network: () => Promise<NetworkKind>;
  /** Each change of path, so a parked download moves when the connection is back instead of on the next poll. */
  onNetworkChange?: (listener: (kind: NetworkKind) => void) => () => void;
  /** Paused-download state persisted across restarts, keyed by model id. */
  savedDownload: (id: string) => unknown;
  saveDownload: (id: string, state: unknown | null) => void;
}

/**
 * Play Core only binds inside an app Play itself installed; a sideload, an emulator without Play services or a stripped
 * build gets a bind failure instead of a pack, and the message it throws is raw Java (QA F26).
 */
const PLAY_UNAVAILABLE = /play-unavailable|failed to bind|service is not (?:available|connected)|api not available|play store/i;
export const isPlayUnavailable = (message: string): boolean => PLAY_UNAVAILABLE.test(message);
