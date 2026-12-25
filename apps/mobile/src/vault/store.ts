import { Platform } from "react-native";
import { File } from "expo-file-system";
import {
  BUNDLED_MANIFEST,
  DeliveryLanes,
  ENGINE_VERSION,
  NOT_INSTALLED,
  assessGguf,
  isInstalled,
  loadManifest,
  modelParts,
  pickDefault,
  roomNote,
  backoffMs,
  installErrorKind,
  isNoSpaceError,
  requiredFreeBytes,
  transition,
  visionPackFor,
  type CatalogManifest,
  type CatalogModel,
  type DeliverySource,
  type GgufError,
  type InstallEvent,
  type InstallState,
  type NetworkKind,
  type RoomNote,
  type StorageRoom,
} from "@inborn/core";
import type { DeliveryPlan, ModelDelivery } from "./delivery";
import { DEV_MODELS_BASE_URL, devBuild } from "./devFlags";
import { freeDiskBytes, readDevice, type DeviceInfo } from "./device";
import { networkKind, onNetworkChange } from "./network";
import { contentHead, contentSize, copyContent, fileGgufHeader, fileSha256, moveFile } from "./hash";
import { DEV_MODEL_HOSTS, HttpsDelivery, NoSpaceError, PausedError, WIFI_POLL_MS } from "./httpsDelivery";
import { reportStorageFull } from "../services/storageFull";
import { newestDelivery, type DeliveredInstall, type DeliveryCandidate } from "./lastDelivery";
import { pickModelLocation, type ModelLocation } from "./locate";
import { bundledModelFile, devFallbackFile, fileSize, modelFile, safeDelete, vaultDir } from "./paths";
import { PlayDelivery } from "./playDelivery";
import { includedWithApp } from "./included";
import { offeredHere } from "./offered";
import { RETIRED_MODELS, RETIRED_PACKS } from "./retired";
import { readRecord, writeRecord, type ImportedModel, type VaultRecord } from "./record";
import { downloadAwake } from "./keepAwake";
import { isUserTap, type UserTap } from "./intent";

type ImportResult = { ok: true; model: CatalogModel } | { ok: false; reason: GgufError["reason"] | "copy-failed" | "no-space" };

/** The four bytes every GGUF starts with ("GGUF"), as the provider head comes back. */
const GGUF_MAGIC_BASE64 = "R0dVRg==";

/** A .gguf in the vault folder that neither the catalog nor an import registered (copied by hand, a crash mid-import): shown, counted, removable, never loaded. */
export interface StrayFile {
  file: string;
  bytes: number;
  path: string;
}
export const STRAY_PREFIX = "stray:";

/** `importOnly`: this platform's store never carries the file (sharp-phi has no Play pack), so the card offers import instead of a dead Install. */
export type VaultEntry = { model: CatalogModel; state: InstallState; plan: DeliveryPlan | null; imported?: ImportedModel; stray?: StrayFile; importOnly?: boolean; hf?: boolean };
export type ManifestStatus = { ok: true } | { ok: false; problem: string };

export type { DeliveredInstall } from "./lastDelivery";

/**
 * Everything the vault screens and the engine need about models on this device (spec §5.4, §8.4).
 * One instance per app run; screens subscribe, the engine asks for the default installed model.
 */
export class VaultStore {
  readonly manifest: CatalogManifest;
  readonly manifestStatus: ManifestStatus;
  readonly device: DeviceInfo;
  private record: VaultRecord;
  private states = new Map<string, InstallState>();
  private strays: StrayFile[] = [];
  private listeners = new Set<() => void>();
  private delivery: ModelDelivery;
  private booted: Promise<void> | null = null;
  private lanes = new DeliveryLanes();
  private spacePoll: ReturnType<typeof setInterval> | null = null;
  /* The stricter default until AppServices has read the user's prefs: no cellular gigabyte is spent by a race. */
  private wifiOnlyPref = true;
  /** A chat model whose file was found gone at use time, for the chat's one honest line. */
  private missing: string | null = null;

  constructor(manifest: CatalogManifest = BUNDLED_MANIFEST, device?: DeviceInfo) {
    const check = loadManifest(manifest);
    this.manifestStatus = check.ok ? { ok: true } : { ok: false, problem: check.problem };
    /* An unverifiable manifest still lists models (nothing to hide) but every delivery is refused. */
    this.manifest = check.ok ? withDevBaseUrl(check.manifest) : { ...manifest, models: manifest.models, baseUrl: "" };
    this.device = device ?? readDevice();
    this.record = readRecord();
    const ctx = {
      manifest: this.manifest,
      wifiOnly: () => this.wifiOnlyPref,
      network: networkKind,
      onNetworkChange: (listener: (kind: NetworkKind) => void) => onNetworkChange(listener),
      savedDownload: (id: string) => this.record.downloads[id],
      saveDownload: (id: string, state: unknown | null) => {
        if (state) this.record.downloads[id] = state as VaultRecord["downloads"][string];
        else delete this.record.downloads[id];
        this.persist();
      },
    };
    /* Debug APKs cannot reach Play Core; pointing a dev bundle at scripts/serve-models.mjs gives Android the same HTTPS path the other platforms use. */
    this.delivery = Platform.OS === "android" && !(devBuild() && DEV_MODELS_BASE_URL) ? new PlayDelivery([...playPackNames(this.manifest), ...RETIRED_MODELS.flatMap((m) => m.packs), ...RETIRED_PACKS]) : new HttpsDelivery(ctx);
    for (const m of this.deliverable()) this.states.set(m.id, NOT_INSTALLED);
  }

  /** Catalog models plus the Hugging Face picks (§7.2): everything the platform delivery can fetch and verify. */
  private deliverable(): CatalogModel[] {
    return [...this.manifest.models, ...Object.values(this.record.hf)];
  }

  /** Scans disk once; safe to await many times. */
  ready(): Promise<void> {
    return (this.booted ??= this.scan());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  private persist(): void {
    writeRecord(this.record);
  }

  private set(id: string, state: InstallState): void {
    this.states.set(id, state);
    if (state.kind === "needs-space" && !this.spacePoll) this.spacePoll = setInterval(() => this.recheckSpace(), SPACE_POLL_MS);
    this.notify();
  }

  /** "Free up N" follows the disk: the line updates or clears as space comes back, without another Install tap (QA O11). */
  recheckSpace(): void {
    const ids = [...this.states].filter(([, s]) => s.kind === "needs-space").map(([id]) => id);
    if (!ids.length) {
      if (this.spacePoll) clearInterval(this.spacePoll);
      this.spacePoll = null;
      return;
    }
    const freeBytes = freeDiskBytes();
    for (const id of ids) this.dispatch(id, { type: "space-check", freeBytes });
  }

  private dispatch(id: string, event: InstallEvent): InstallState {
    const next = transition(this.states.get(id) ?? NOT_INSTALLED, event);
    this.set(id, next);
    return next;
  }

  private async scan(): Promise<void> {
    if (Platform.OS === "web") return;
    this.dropRetired();
    await this.dropUnrequestedPacks();
    for (const model of this.deliverable()) {
      const bundled = bundledModelFile(model.id) ?? devBundledStandIn(model.id);
      if (bundled) {
        this.adoptBundled(model, bundled);
        continue;
      }
      const rec = this.record.installs[model.id];
      let located = this.delivery.locate(model);
      /* A verified install that still lives in Play's pack (made before adopt()) moves into the vault and leaves Play. */
      if (rec?.via === "play" && located && !rec.loading && !rec.quarantined) {
        const own = this.delivery.adopt?.(model);
        if (own && onDiskBytes(model, own) === rec.bytes) {
          void this.delivery.release?.(model, own);
          located = own;
        }
      }
      if (rec && located && onDiskBytes(model, located) === rec.bytes) {
        /* A model the install used to bring and no longer does is the user's own file now: counted in storage, removable. */
        if (rec.via === "bundled" && this.delivery.plan(model)?.via !== "bundled") rec.via = Platform.OS === "android" ? "play" : "https";
        const via = rec.via;
        this.states.set(model.id, rec.loading || rec.quarantined ? { kind: "quarantined", path: located, bytes: rec.bytes, sha256: rec.sha256, via } : { kind: "ready", path: located, bytes: rec.bytes, sha256: rec.sha256, via });
        if (rec.loading) rec.quarantined = true;
        continue;
      }
      if (located && !rec) {
        /* A pack still in Play's directory with no record is Play's restore (dropped above), never a model the user chose. */
        if (Platform.OS === "android" && !located.startsWith(vaultDir().uri)) {
          this.states.set(model.id, NOT_INSTALLED);
          continue;
        }
        /* Delivered outside this store (a file put in place by hand): verify before trusting. */
        await this.adopt(model, located, Platform.OS === "android" ? "play" : this.record.hf[model.id] ? "hf" : "https");
        continue;
      }
      if (this.record.downloads[model.id]) {
        this.states.set(model.id, { kind: "delivering", via: this.record.hf[model.id] ? "hf" : "https", bytes: fileSize(modelFile(`${model.file}.part`)), total: model.bytes, paused: true, waitingForWifi: false, needsConfirmation: false });
        continue;
      }
      /* Play unbinds every on-demand pack from the app on a version update while the bytes stay on the phone;
         forgetting the record here is what made the vault offer a fresh 1.3 GB download (purchases run §K). */
      if (rec && !located && rec.via !== "play") delete this.record.installs[model.id];
      this.states.set(model.id, NOT_INSTALLED);
    }
    for (const imp of Object.values(this.record.imports)) {
      const f = modelFile(imp.file);
      if (!f.exists) delete this.record.imports[imp.id];
      else this.states.set(imp.id, { kind: "ready", path: f.uri, bytes: imp.bytes, sha256: imp.sha256, via: "import" });
    }
    this.strays = this.scanStrays();
    this.persist();
    this.notify();
    void this.requestKnownPacks();
  }

  /**
   * After the emergency wipe: memory follows the disk again. The record is read anew (gone with the models, kept
   * without them), every state, download and stray is rescanned, and the default points at a model that is still here.
   */
  async rescan(): Promise<void> {
    for (const [id, s] of this.states) {
      const model = this.model(id);
      if (s.kind === "delivering" && !s.paused && model) await this.delivery.cancel(model).catch(() => undefined);
      downloadAwake.release(id);
    }
    if (this.spacePoll) clearInterval(this.spacePoll);
    this.spacePoll = null;
    this.lanes = new DeliveryLanes();
    this.record = readRecord();
    this.states = new Map(this.deliverable().map((m) => [m.id, NOT_INSTALLED]));
    this.strays = [];
    this.missing = null;
    this.booted = this.scan();
    await this.booted;
    this.keepDefaultInstalled();
    this.notify();
  }

  /** A ready file that is gone from disk becomes not-installed with a normal Download offer; true when that just happened. */
  forgetMissing(id: string): boolean {
    const s = this.states.get(id);
    if (Platform.OS === "web" || s?.kind !== "ready" || s.via === "bundled" || new File(s.path).exists) return false;
    console.warn(`[vault] ${id}: ${s.path} is gone, forgetting it`);
    if (this.model(id)?.role === "chat") this.missing = id;
    if (this.record.imports[id]) {
      delete this.record.imports[id];
      this.states.delete(id);
    } else {
      /* Play keeps the bytes of a pack it unbound; its record is what asks for the pack again (scan). */
      if (this.record.installs[id]?.via !== "play") delete this.record.installs[id];
      this.states.set(id, NOT_INSTALLED);
    }
    this.keepDefaultInstalled();
    this.persist();
    /* Found while a screen renders (a snapshot, the engine's model getter): listeners run after it. */
    queueMicrotask(() => this.notify());
    return true;
  }

  /** The chat model last found gone, until someone takes the news. */
  missingModel(): string | null {
    return this.missing;
  }

  takeMissing(): string | null {
    const id = this.missing;
    this.missing = null;
    if (id) this.notify();
    return id;
  }

  private keepDefaultInstalled(): void {
    const id = this.record.defaultModelId;
    if (id && this.locate(id)) return;
    const next = this.activeModel()?.model.id;
    if (next === id) return;
    if (next) this.record.defaultModelId = next;
    else delete this.record.defaultModelId;
    this.persist();
  }

  /**
   * Every app update unbinds the on-demand packs while Play keeps their bytes (purchases run §K). A recorded pack is
   * asked for again without a tap only when Play reports it COMPLETED on this device; anything else stays not-installed
   * until the user's button that names the size (S02). Runs on the boot scan and on vault open.
   */
  async requestKnownPacks(): Promise<void> {
    for (const model of this.manifest.models) {
      if (this.states.get(model.id)?.kind !== "not-installed") continue;
      const plan = this.manifestStatus.ok ? this.delivery.plan(model) : null;
      /* A model the install itself brought (Android install-time pack) is unpacked without a tap: no byte crosses the network. */
      const shipped = plan?.via === "bundled";
      if (!shipped && (this.record.installs[model.id]?.via !== "play" || plan?.via !== "play")) continue;
      if (await this.delivery.heldOnDevice?.(model).catch(() => false)) void this.deliverModel(model.id, { withPhotos: false, silent: true });
    }
  }

  /** A model that left the catalog has no card to remove it from, so its bytes go on the first start of the version that dropped it. */
  private dropRetired(): void {
    for (const { id, files } of RETIRED_MODELS) {
      if (this.model(id)) continue;
      for (const file of files.flatMap((f) => [modelFile(f), modelFile(`${f}.part`)])) if (file.exists) safeDelete(file);
      delete this.record.installs[id];
      delete this.record.downloads[id];
      if (this.record.defaultModelId === id) delete this.record.defaultModelId;
    }
  }

  /** Before the boot scan looks at any pack: whatever Play restored on its own goes, and once per install Play's record of this device is swept clean. */
  private async dropUnrequestedPacks(): Promise<void> {
    if (!this.delivery.dropUnrequested) return;
    const requested = new Set<string>();
    for (const model of this.manifest.models) {
      if (!this.record.installs[model.id] && !this.record.downloads[model.id]) continue;
      for (const d of model.delivery) if (d.kind === "play-asset-pack") requested.add(d.pack);
    }
    const dropped = await this.delivery.dropUnrequested(requested, this.record.swept !== PLAY_SWEEP).catch(() => [] as string[]);
    if (dropped.length) console.warn(`[vault] dropped Play packs no tap asked for: ${dropped.join(", ")}`);
    this.record.swept = PLAY_SWEEP;
  }

  /**
   * The photo pack that comes with a chat model as one choice: Instant's projector on Android, where both are Play
   * packs. Null when the pack comes by its own download (HTTPS, the photo hold card).
   */
  photoPackOf(id: string): CatalogModel | null {
    const model = this.model(id);
    if (model?.role !== "chat" || !model.vision) return null;
    const pack = visionPackFor(id);
    const packModel = pack ? this.model(pack.id) : undefined;
    /* Only the projector that ships with the app on iOS rides along; Fast's comes through its own photo card. */
    if (!packModel?.delivery.some((d) => d.kind === "bundled") || !this.manifestStatus.ok || this.delivery.plan(packModel)?.via !== "play") return null;
    return packModel;
  }

  /** The copy the store signed is ready at once; it is hashed once, in the background, and the verdict is kept so no launch re-reads 500 MB (§5.4). */
  private adoptBundled(model: CatalogModel, file: File): void {
    const bytes = fileSize(file);
    const rec = this.record.installs[model.id];
    const known = rec?.via === "bundled" && rec.verifiedAt && rec.bytes === bytes ? rec : undefined;
    if (known) {
      if (known.sha256 !== model.sha256) {
        this.states.set(model.id, { kind: "corrupt", reason: "hash-mismatch", via: "bundled" });
        return;
      }
      this.states.set(model.id, known.loading || known.quarantined ? { kind: "quarantined", path: file.uri, bytes, sha256: known.sha256, via: "bundled" } : { kind: "ready", path: file.uri, bytes, sha256: known.sha256, via: "bundled" });
      if (known.loading) known.quarantined = true;
      return;
    }
    this.record.installs[model.id] = { file: model.file, bytes, sha256: model.sha256, via: "bundled", installedAt: rec?.installedAt ?? Date.now() };
    this.states.set(model.id, { kind: "ready", path: file.uri, bytes, sha256: model.sha256, via: "bundled" });
    void this.verifyBundled(model, file);
  }

  private async verifyBundled(model: CatalogModel, file: File): Promise<void> {
    try {
      const sha = await fileSha256(file);
      const rec = this.record.installs[model.id];
      if (rec?.via !== "bundled") return;
      rec.sha256 = sha;
      rec.verifiedAt = Date.now();
      this.persist();
      if (sha !== model.sha256) {
        console.warn(`[vault] ${model.id}: bundled copy sha256 ${sha} != catalog ${model.sha256}`);
        this.set(model.id, { kind: "corrupt", reason: "hash-mismatch", via: "bundled" });
      }
    } catch (e: unknown) {
      console.warn(`[vault] ${model.id}: bundled copy not hashed`, e);
    }
  }

  /** Verifies a file found on disk against the catalog (hash + header) and records it. */
  private async adopt(model: CatalogModel, path: string, via: DeliverySource): Promise<InstallState> {
    this.set(model.id, { kind: "verifying", via, bytes: fileSize(new File(path)) });
    return this.checkAndRecord(model, path, via, (s) => this.set2(model.id, s));
  }

  /** Every shard is hashed against the manifest (spec §5.4); one bad shard makes the whole model corrupt. */
  private async checkAndRecord(model: CatalogModel, path: string, via: DeliverySource, commit: (s: InstallState) => InstallState): Promise<InstallState> {
    const dir = path.slice(0, path.lastIndexOf("/") + 1);
    try {
      let total = 0;
      for (const shard of modelParts(model)) {
        const file = new File(`${dir}${shard.file}`);
        const sha = await fileSha256(file);
        if (sha !== shard.sha256) {
          console.warn(`[vault] ${model.id}: ${shard.file} sha256 ${sha} != catalog ${shard.sha256}`);
          /* Play owns its pack files; the vault's own copy of them goes, so the next Download fetches again. */
          const ours = modelParts(model).every((p) => modelFile(p.file).uri === `${dir}${p.file}`);
          if (via !== "play" || ours) for (const p of modelParts(model)) safeDelete(new File(`${dir}${p.file}`));
          return commit({ kind: "corrupt", reason: "hash-mismatch", via });
        }
        total += fileSize(file);
      }
      this.record.installs[model.id] = { file: model.file, bytes: total, sha256: model.sha256, via, installedAt: Date.now() };
      if (this.missing === model.id) this.missing = null;
      /* A default left by an earlier version steps back once a model this version offers has arrived. */
      const current = this.record.defaultModelId ? this.manifest.models.find((m) => m.id === this.record.defaultModelId) : undefined;
      if (model.role === "chat" && offeredHere(model) && current && !offeredHere(current)) this.record.defaultModelId = model.id;
      this.persist();
      const done = commit({ kind: "ready", path, bytes: total, sha256: model.sha256, via });
      if (via === "play") void this.delivery.release?.(model, path);
      return done;
    } catch (e: unknown) {
      return commit({ kind: "failed", via, error: errorText(e), retryable: true });
    }
  }

  private set2(id: string, state: InstallState): InstallState {
    this.set(id, state);
    return state;
  }

  // ---- queries ----------------------------------------------------------------

  /* Read from the record, not from a live download: the delivery is over long before anyone opens Proof (F206). */
  lastDelivery(): DeliveredInstall | null {
    const candidate = (id: string, bytes: number, via: DeliverySource, at: number): DeliveryCandidate => ({ id, name: this.model(id)?.name ?? "", bytes, via, at, ready: this.state(id).kind === "ready" });
    return newestDelivery([
      ...Object.entries(this.record.installs).map(([id, rec]) => candidate(id, rec.bytes, rec.via, rec.installedAt)),
      ...Object.values(this.record.imports).map((imp) => candidate(imp.id, imp.bytes, "import", imp.importedAt)),
    ]);
  }

  /** The catalog models to put in front of the user here: what this surface offers, and whatever is already on the disk. */
  offered(): CatalogModel[] {
    return this.manifest.models.filter((m) => offeredHere(m) || this.state(m.id).kind !== "not-installed");
  }

  entries(): VaultEntry[] {
    const catalog = this.offered().map((model) => {
      const plan = this.manifestStatus.ok ? this.delivery.plan(model) : null;
      const importOnly = !plan && Platform.OS === "android" && !model.delivery.some((d) => d.kind === "play-asset-pack");
      return { model, state: this.states.get(model.id) ?? NOT_INSTALLED, plan, importOnly };
    });
    const hf = Object.values(this.record.hf).map((model) => ({ model, state: this.states.get(model.id) ?? NOT_INSTALLED, plan: this.manifestStatus.ok ? this.delivery.plan(model) : null, hf: true }));
    const imports = Object.values(this.record.imports).map((imp) => ({ model: importedAsModel(imp), state: this.states.get(imp.id) ?? NOT_INSTALLED, plan: null, imported: imp }));
    const strays = this.strays.map((s) => ({ model: strayAsModel(s), state: { kind: "ready", path: s.path, bytes: s.bytes, sha256: "", via: "import" } as InstallState, plan: null, stray: s }));
    return [...catalog, ...hf, ...imports, ...strays];
  }

  /** Files in the vault folder that no catalog part, import or download owns (QA B17). */
  private scanStrays(): StrayFile[] {
    const known = new Set<string>(["vault.json"]);
    for (const m of this.deliverable()) for (const p of modelParts(m)) known.add(p.file);
    for (const imp of Object.values(this.record.imports)) known.add(imp.file);
    const out: StrayFile[] = [];
    try {
      for (const e of vaultDir().list()) if (e instanceof File && /\.gguf$/i.test(e.name) && !known.has(e.name)) out.push({ file: e.name, bytes: fileSize(e), path: e.uri });
    } catch {
      /* no vault directory yet */
    }
    return out;
  }

  state(id: string): InstallState {
    return this.states.get(id) ?? NOT_INSTALLED;
  }

  model(id: string): CatalogModel | undefined {
    return this.manifest.models.find((m) => m.id === id) ?? this.record.hf[id] ?? (this.record.imports[id] ? importedAsModel(this.record.imports[id]!) : undefined);
  }

  /** Whether this build can bring the file here at all: on Android only a Play asset pack, elsewhere HTTPS. */
  canDeliver(id: string): boolean {
    const model = this.model(id);
    return !!model && this.manifestStatus.ok && this.delivery.plan(model) !== null;
  }

  /** Whether the store that delivers here answers at all: false only when Play itself is absent, not when a file simply has no pack. */
  deliveryReachable(): boolean {
    return this.delivery.reachable?.() ?? true;
  }

  /** A file picked in the Hugging Face search joins the vault as a not-installed model; Install then runs the usual HTTPS + hash path. */
  addHfModel(model: CatalogModel): VaultEntry {
    if (!this.record.hf[model.id]) {
      this.record.hf[model.id] = model;
      this.states.set(model.id, NOT_INSTALLED);
      this.persist();
      this.notify();
    }
    const stored = this.record.hf[model.id]!;
    return { model: stored, state: this.state(model.id), plan: this.manifestStatus.ok ? this.delivery.plan(stored) : null, hf: true };
  }

  /** Bytes the vault holds (catalog files + imports), for the header counter (S30). */
  storageUsedBytes(): number {
    let sum = 0;
    for (const s of this.states.values()) if (isInstalled(s) && s.via !== "bundled") sum += s.bytes;
    for (const s of this.strays) sum += s.bytes;
    return sum;
  }

  freeDiskBytes(): number {
    return freeDiskBytes();
  }

  /** Free disk now; a model already here or on its way needs none. Every recommendation this vault makes reads it. */
  room(): StorageRoom {
    const onDisk = [...this.states.entries()].filter(([, s]) => isInstalled(s) || s.kind === "delivering" || s.kind === "verifying").map(([id]) => id);
    return { freeBytes: freeDiskBytes(), onDisk };
  }

  private recommended(room: StorageRoom | null): CatalogModel | undefined {
    return pickDefault(this.manifest.models.filter(offeredHere), this.device, room) ?? pickDefault(this.offered(), this.device, room);
  }

  recommendedId(): string | undefined {
    return this.recommended(this.room())?.id;
  }

  recommendedRoomNote(): RoomNote | null {
    return roomNote(this.room(), (room) => this.recommended(room));
  }

  wifiOnly(): boolean {
    return this.wifiOnlyPref;
  }

  /** Mirrors S52 › Downloads › "Wi-Fi only" (AppServices pushes it): the setting is stored once, in the app prefs. */
  setWifiOnly(v: boolean): void {
    if (this.wifiOnlyPref === v) return;
    this.wifiOnlyPref = v;
    this.notify();
  }

  /** The model the engine loads: the chosen default if installed, else the recommended one, else any installed chat model. */
  activeModel(): { model: CatalogModel; path: string } | null {
    const order = [this.record.defaultModelId, this.recommendedId(), ...this.manifest.models.map((m) => m.id), ...Object.keys(this.record.hf), ...Object.keys(this.record.imports)];
    for (const id of order) {
      if (!id) continue;
      const m = this.model(id);
      if (m?.role !== "chat") continue;
      const loc = this.locate(id);
      if (loc) return { model: m, path: loc.path };
    }
    return null;
  }

  /** Where the engine would load this model from right now: bundled > hand-pushed Documents file > vault copy, else null. */
  locate(id: string): ModelLocation | null {
    this.forgetMissing(id);
    const s = this.states.get(id);
    const ready = s?.kind === "ready" ? s : null;
    const bundled = ready?.via === "bundled" ? ready.path : null;
    const dev = !bundled && id === "instant" && Platform.OS !== "web" ? devFallbackFile() : null;
    return pickModelLocation({ bundled, documents: dev?.exists ? dev.uri : null, downloaded: ready && !bundled ? ready.path : null });
  }

  defaultModelId(): string | undefined {
    return this.record.defaultModelId;
  }

  setDefault(id: string): void {
    this.record.defaultModelId = id;
    this.persist();
    this.notify();
  }

  /** Called around engine.load(): a crash between the two calls leaves `loading` set, which quarantines the model at next boot. `ok` false: the load threw. */
  markLoading(id: string, loading: boolean, ok = true): void {
    if (Platform.OS === "web") return;
    const rec = this.record.installs[id];
    if (rec) {
      rec.loading = loading;
      if (!loading && ok) {
        rec.lastLoadedAt = Date.now();
        rec.quarantined = false;
      }
      this.persist();
    }
    if (!loading && ok) this.dispatch(id, { type: "load-ok" });
  }

  // ---- commands ---------------------------------------------------------------

  /** `tap`: the user's tap on a button that named the size; a fetch whose pack content changed is a real download (S02). */
  async install(id: string, tap: UserTap, { withPhotos = true }: { withPhotos?: boolean } = {}): Promise<InstallState> {
    if (!isUserTap(tap)) throw new Error(`install ${id} without a user tap`);
    return this.deliverModel(id, { withPhotos, silent: false });
  }

  private async deliverModel(id: string, { withPhotos, silent }: { withPhotos: boolean; silent: boolean }): Promise<InstallState> {
    const model = this.model(id);
    if (!model) throw new Error(`unknown model ${id}`);
    const plan = this.manifestStatus.ok ? this.delivery.plan(model) : null;
    if (!plan) return this.set2(id, { kind: "failed", via: "https", error: "no-delivery", retryable: false });
    const photos = withPhotos ? this.photoPackOf(id) : null;
    const state = this.dispatch(id, { type: "request", via: plan.via, requiredBytes: requiredFreeBytes(model.bytes + (photos?.bytes ?? 0)), freeBytes: freeDiskBytes() });
    if (state.kind !== "delivering") return state;
    if (photos && this.state(photos.id).kind === "not-installed") void this.deliverModel(photos.id, { withPhotos: false, silent });
    await this.lanes.acquire(id, model.bytes);
    if (this.state(id).kind !== "delivering") return this.state(id);
    try {
      let lastTick = 0;
      const path = await this.deliverAcrossDrops(model, silent, (e) => {
        downloadAwake.onEvent(id, e);
        /* Five parallel downloads tick every 100 ms each; one repaint per file per half second keeps the JS thread free for the small file's verify. */
        if (e.type === "progress" && e.bytes < e.total && Date.now() - lastTick < PROGRESS_TICK_MS) return;
        if (e.type === "progress") lastTick = Date.now();
        this.dispatch(id, e);
      });
      this.lanes.release(id);
      downloadAwake.release(id);
      const deliveredAt = Date.now();
      this.dispatch(id, { type: "delivered", bytes: fileSize(new File(path)) });
      const verified = await this.verify(model, path, plan.via);
      if (__DEV__) console.log(`[vault] ${id} ${verified.kind} · verified in ${Date.now() - deliveredAt} ms`);
      return verified;
    } catch (e: unknown) {
      this.lanes.release(id);
      downloadAwake.release(id);
      if (e instanceof PausedError) return this.dispatch(id, { type: "pause" });
      if (e instanceof NoSpaceError || isNoSpaceError(e)) {
        reportStorageFull();
        return this.dispatch(id, { type: "no-space", requiredBytes: requiredFreeBytes(model.bytes), freeBytes: freeDiskBytes() });
      }
      const msg = errorText(e);
      if (msg === "canceled") return this.dispatch(id, { type: "cancel" });
      /* Play cannot serve this build at all (QA F26): the vault says so in its own words and offers import, instead of a raw Play message behind a Try again that can never work. */
      if (msg === "play-unavailable") return this.dispatch(id, { type: "error", error: "no-delivery", retryable: false });
      return this.dispatch(id, { type: "error", error: msg, retryable: true });
    }
  }

  /**
   * A transfer the connection dropped (Airplane Mode mid-download, a HEAD with no route) waits for a path and starts
   * again by itself, from the saved resume data or the bytes on disk: no Try again. A path that claims to be up and
   * still fails is retried a few times with backoff, then reported.
   */
  private async deliverAcrossDrops(model: CatalogModel, silent: boolean, emit: (e: InstallEvent) => void): Promise<string> {
    for (let attempt = 0; ; ) {
      try {
        return await this.delivery.deliver(model, emit, { silent });
      } catch (e: unknown) {
        if (installErrorKind(errorText(e)) !== "offline" || this.state(model.id).kind !== "delivering") throw e;
        const online = (await networkKind()) !== "none";
        if (online && attempt >= MAX_DROPS) throw e;
        emit({ type: "waiting-for-network" });
        if (online) await this.sleepUnlessCancelled(model.id, backoffMs(attempt++));
        else await this.untilOnline(model.id);
      }
    }
  }

  /** Resolves once a path is back; throws "canceled" if the user cancelled the wait. */
  private async untilOnline(id: string): Promise<void> {
    while ((await networkKind()) === "none") await this.sleepUnlessCancelled(id, WIFI_POLL_MS);
  }

  private async sleepUnlessCancelled(id: string, ms: number): Promise<void> {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(done, ms);
      const unwatch = onNetworkChange(() => done());
      const unsubscribe = this.subscribe(() => {
        if (this.state(id).kind !== "delivering") done();
      });
      function done(): void {
        clearTimeout(timer);
        unwatch();
        unsubscribe();
        resolve();
      }
    });
    if (this.state(id).kind !== "delivering") throw new Error("canceled");
  }

  private verify(model: CatalogModel, path: string, via: DeliverySource): Promise<InstallState> {
    return this.checkAndRecord(model, path, via, (s) => {
      if (s.kind === "ready") return this.dispatch(model.id, { type: "verified", path: s.path, bytes: s.bytes, sha256: s.sha256 });
      if (s.kind === "corrupt") return this.dispatch(model.id, { type: "rejected", reason: s.reason });
      return this.dispatch(model.id, { type: "error", error: s.kind === "failed" ? s.error : s.kind, retryable: true });
    });
  }

  async pause(id: string): Promise<void> {
    const m = this.model(id);
    if (m) await this.delivery.pause(m);
  }

  async resume(id: string, tap: UserTap): Promise<InstallState> {
    const s = this.state(id);
    if (s.kind === "delivering" && s.paused) this.set(id, NOT_INSTALLED);
    return this.install(id, tap);
  }

  async cancel(id: string): Promise<void> {
    const m = this.model(id);
    if (m) await this.delivery.cancel(m);
    this.dispatch(id, { type: "cancel" });
    this.lanes.release(id);
    downloadAwake.release(id);
    /* One choice, one Cancel: the photo pack that started with this model stops with it. */
    const photos = this.photoPackOf(id);
    if (photos && this.state(photos.id).kind === "delivering") await this.cancel(photos.id);
  }

  async remove(id: string): Promise<void> {
    if (id.startsWith(STRAY_PREFIX)) {
      const stray = this.strays.find((s) => strayId(s) === id);
      if (stray) safeDelete(new File(stray.path));
      this.strays = this.scanStrays();
      this.notify();
      return;
    }
    const current = this.state(id);
    const model = this.model(id);
    if (model && includedWithApp(model, current)) return;
    const imp = this.record.imports[id];
    if (imp) {
      safeDelete(modelFile(imp.file));
      delete this.record.imports[id];
    } else {
      if (model) await this.delivery.remove(model);
      delete this.record.installs[id];
      delete this.record.hf[id];
    }
    if (this.record.defaultModelId === id) delete this.record.defaultModelId;
    this.persist();
    this.dispatch(id, { type: "removed" });
  }

  /** Import any GGUF the user picked or opened (spec §7.2): header check, copy into the vault, hash, register. */
  async importFile(sourceUri: string, displayName?: string): Promise<ImportResult> {
    /* The same file offered twice while it copies (opened again, the picker mid-import) joins the import in flight. */
    const inFlight = this.importing.get(sourceUri);
    if (inFlight) return inFlight;
    const run = this.importOnce(sourceUri, displayName).finally(() => this.importing.delete(sourceUri));
    this.importing.set(sourceUri, run);
    return run;
  }

  private readonly importing = new Map<string, Promise<ImportResult>>();

  private async importOnce(sourceUri: string, displayName?: string): Promise<ImportResult> {
    /* A provider's content:// item (Android: the picker, a browser download opened with Inborn) is readable only through
       the resolver, so it is copied in natively first and checked from the copy; a file:// is checked before it is copied. */
    const fromProvider = sourceUri.startsWith("content:");
    const source = new File(sourceUri);
    const name = displayName ?? (fromProvider ? undefined : source.name) ?? "model.gguf";
    const id = `import:${name.replace(/[^a-zA-Z0-9._-]+/g, "_")}`;
    const fileName = `${id.slice("import:".length)}`.replace(/\.gguf$/i, "") + ".gguf";
    const dest = modelFile(fileName);
    let header;
    let bytes;
    if (fromProvider) {
      let head;
      let announced;
      try {
        head = await contentHead(sourceUri, 4);
        announced = (await contentSize(sourceUri)) ?? 0;
      } catch (e: unknown) {
        /* The grant is gone (the provider's item moved, the app restarted): a read error, not a bad file. */
        console.warn("[vault] provider read failed", e);
        return { ok: false, reason: "copy-failed" };
      }
      if (head !== GGUF_MAGIC_BASE64) return { ok: false, reason: "not-gguf" };
      /* The same file again (the download opened twice): the verified copy stays, nothing is copied. */
      const known = this.record.imports[id];
      if (known && announced > 0 && known.bytes === announced && dest.exists && fileSize(dest) === announced) {
        this.set(id, { kind: "ready", path: dest.uri, bytes: announced, sha256: known.sha256, via: "import" });
        return { ok: true, model: importedAsModel(known) };
      }
      if (freeDiskBytes() < requiredFreeBytes(announced)) return { ok: false, reason: "no-space" };
      /* Into a .part first: the model's own file changes only once the copy is whole and its header verified. */
      const part = modelFile(`${fileName}.part`);
      const before = this.states.get(id) ?? NOT_INSTALLED;
      const giveUp = (reason: "copy-failed" | "no-space" | "truncated" | GgufError["reason"]) => {
        safeDelete(part);
        this.set(id, before);
        return { ok: false as const, reason };
      };
      this.set(id, { kind: "verifying", via: "import", bytes: announced });
      try {
        safeDelete(part);
        bytes = await copyContent(sourceUri, part.uri);
      } catch (e: unknown) {
        console.warn("[vault] import copy failed", e);
        if (isNoSpaceError(e)) reportStorageFull();
        return giveUp(isNoSpaceError(e) ? "no-space" : "copy-failed");
      }
      if (bytes <= 0 || (announced > 0 && bytes !== announced)) return giveUp("truncated");
      try {
        header = await fileGgufHeader(part);
      } catch (e: unknown) {
        return giveUp((e as Partial<GgufError>).reason ?? "not-gguf");
      }
      const verdict = assessGguf(header);
      if (!verdict.ok) return giveUp(verdict.reason);
      try {
        moveFile(part.uri, dest.uri);
      } catch (e: unknown) {
        console.warn("[vault] import move failed", e);
        return giveUp("copy-failed");
      }
    } else {
      try {
        header = await fileGgufHeader(source);
      } catch (e: unknown) {
        const reason = (e as Partial<GgufError>).reason ?? "not-gguf";
        return { ok: false, reason };
      }
      const verdict = assessGguf(header);
      if (!verdict.ok) return { ok: false, reason: verdict.reason };
      bytes = fileSize(source);
      if (bytes <= 0) return { ok: false, reason: "truncated" };
      /* The same file again (the dev auto-import on every vault mount, a second tap): keep the verified copy, which may be the one the engine has mapped. */
      const known = this.record.imports[id];
      if (known && known.bytes === bytes && dest.exists && fileSize(dest) === bytes) {
        this.set(id, { kind: "ready", path: dest.uri, bytes, sha256: known.sha256, via: "import" });
        return { ok: true, model: importedAsModel(known) };
      }
      if (freeDiskBytes() < requiredFreeBytes(bytes)) return { ok: false, reason: "no-space" };
      try {
        safeDelete(dest);
        await source.copy(dest);
      } catch (e: unknown) {
        console.warn("[vault] import copy failed", e);
        return { ok: false, reason: "copy-failed" };
      }
    }
    this.set(id, { kind: "verifying", via: "import", bytes });
    /* File.copy() returns while Android is still writing (a 508 MB import hashed at 342 MB); hash only once the copy has all the bytes. */
    for (let i = 0; fileSize(dest) < bytes && i < 600; i++) await new Promise((r) => setTimeout(r, 200));
    if (fileSize(dest) !== bytes) {
      safeDelete(dest);
      delete this.record.imports[id];
      this.persist();
      this.set(id, NOT_INSTALLED);
      return { ok: false, reason: "copy-failed" };
    }
    const sha256 = await fileSha256(dest);
    const imp: ImportedModel = { id, name: header.name ?? name.replace(/\.gguf$/i, ""), file: fileName, bytes, sha256, arch: header.arch, sizeLabel: header.sizeLabel, quant: header.quant, contextLength: header.contextLength, importedAt: Date.now() };
    this.record.imports[id] = imp;
    this.persist();
    this.set(id, { kind: "ready", path: dest.uri, bytes, sha256, via: "import" });
    return { ok: true, model: importedAsModel(imp) };
  }

  vaultPath(): string {
    return vaultDir().uri;
  }
}

/* Applied only after the signature verified: dev bundles may point the base at scripts/serve-models.mjs (allow-listed host). */
function withDevBaseUrl(manifest: CatalogManifest): CatalogManifest {
  const base = devBuild() ? DEV_MODELS_BASE_URL : undefined;
  if (!base) return manifest;
  try {
    return DEV_MODEL_HOSTS.includes(new URL(base).hostname) ? { ...manifest, baseUrl: base } : manifest;
  } catch {
    return manifest;
  }
}

const playPackNames = (manifest: CatalogManifest): string[] => manifest.models.flatMap((m) => m.delivery.flatMap((d) => (d.kind === "play-asset-pack" ? [d.pack] : [])));
/* Bump to sweep Play's record again on every installed phone. */
const PLAY_SWEEP = 3;

/* A sharded model records the sum of its parts, so the scan must measure every shard next to the first one. */
function onDiskBytes(model: CatalogModel, firstPart: string): number {
  const dir = firstPart.slice(0, firstPart.lastIndexOf("/") + 1);
  return modelParts(model).reduce((sum, p) => sum + fileSize(new File(`${dir}${p.file}`)), 0);
}

/* Dev builds have no store pack; a hand-pushed Documents/instant.gguf stands in for the bundled copy so the vault and the engine agree. */
function devBundledStandIn(modelId: string): File | null {
  if (modelId !== "instant" || !devBuild()) return null;
  const f = devFallbackFile();
  return f.exists ? f : null;
}

const strayId = (s: StrayFile): string => `${STRAY_PREFIX}${s.file}`;

/** A stray file wears the catalog shape so the vault list can render it; its id never reaches the engine. */
export function strayAsModel(s: StrayFile): CatalogModel {
  return importedAsModel({ id: strayId(s), name: s.file, file: s.file, bytes: s.bytes, sha256: "", arch: "?", importedAt: 0 });
}

export function importedAsModel(imp: ImportedModel): CatalogModel {
  return {
    id: imp.id,
    role: "chat",
    name: imp.name,
    vendor: "Imported",
    family: imp.arch,
    params: imp.sizeLabel ?? "?",
    quant: imp.quant ?? "?",
    arch: imp.arch,
    file: imp.file,
    bytes: imp.bytes,
    sha256: imp.sha256,
    license: "Apache-2.0",
    minRamGB: 0,
    recommendedRamGB: 0,
    contextLength: imp.contextLength ?? 0,
    vision: false,
    tools: false,
    goodFor: "",
    battery: "medium",
    goodLanguages: [],
    delivery: [],
    proOnly: false,
    minEngine: ENGINE_VERSION,
  };
}

const PROGRESS_TICK_MS = 500;
/* A path that reports itself up yet drops every request (a Wi-Fi with no internet behind it) is reported after this many. */
const MAX_DROPS = 3;
const SPACE_POLL_MS = 5_000;

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

let shared: VaultStore | null = null;
export function getVault(): VaultStore {
  return (shared ??= new VaultStore());
}
