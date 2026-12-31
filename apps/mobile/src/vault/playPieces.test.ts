import { beforeEach, describe, expect, it, vi } from "vitest";
import { BUNDLED_MANIFEST, type CatalogModel } from "@inborn/core";
import type { VaultRecord } from "./record";
import { userTap } from "./intent";

/*
 * The writer for 8 GB phones is one file of 3.49 GB in three Play packs. The phone below keeps files as lists of what was
 * written into them, so a test can stop the app anywhere, start it again and look at what the user has.
 */
const S = { PENDING: 1, DOWNLOADING: 2, TRANSFERRING: 3, COMPLETED: 4, FAILED: 5, CANCELED: 6, WAITING_FOR_WIFI: 7, NOT_INSTALLED: 8, REQUIRES_USER_CONFIRMATION: 9 };
const VAULT = "/data/files/models";
const PLAY = "/data/files/assetpacks";
const GB = 1e9;
const model = BUNDLED_MANIFEST.models.find((m) => m.id === "writer-e4b") as CatalogModel;
const old = BUNDLED_MANIFEST.models.find((m) => m.id === "writer") as CatalogModel;
const pieces = model.delivery.flatMap((d) => (d.kind === "play-asset-pack" ? [{ pack: d.pack, file: d.file, bytes: d.bytes! }] : []));
const TAP = userTap(model.bytes);
const [ONE, TWO, THREE] = pieces.map((p) => p.pack) as [string, string, string];

type Written = { of: string; bytes: number }[];
const disk = new Map<string, Written>();
const size = (w: Written | undefined): number => (w ?? []).reduce((n, s) => n + s.bytes, 0);
const used = (): number => [...disk.values()].reduce((n, w) => n + size(w), 0);
const cut = (w: Written, at: number): Written => {
  const out: Written = [];
  let room = at;
  for (const s of w) {
    if (room > 0) out.push({ of: s.of, bytes: Math.min(s.bytes, room) });
    room -= s.bytes;
  }
  return out;
};
const clean = (uri: string): string => uri.replace(/^file:\/\//, "");

/* The app dies at the first call that names this step: nothing after it runs, and the call never answers. */
let dieAt: string | null = null;
let capacity = Infinity;
let peak = 0;
let ram = 8;
let chipName: string | null = "Snapdragon 8 Gen 2";
let network: "wifi" | "none" = "wifi";
/* What Play answers a fetch with, once; without one the pack arrives. */
const answers = new Map<string, { status: number; errorCode?: number }>();
/* Packs whose fetch stays open until something happens to them. */
const open = new Set<string>();
const listeners = new Set<(s: unknown) => void>();
const log: string[] = [];
let dialog = 1;
let goodSum = true;
let record: VaultRecord;

/* Every step takes the phone a second, and may bring something with it. */
let clock = 0;
let at: Record<string, () => void> = {};
vi.spyOn(Date, "now").mockImplementation(() => clock);

const dead = <T>(step: string): Promise<T> | null => {
  log.push(step);
  clock += 1000;
  at[step]?.();
  if (dieAt !== step) return null;
  dieAt = null;
  return new Promise<T>(() => undefined);
};
const put = (path: string, w: Written): void => {
  disk.set(path, w);
  peak = Math.max(peak, used());
};
const packState = (name: string, status: number, errorCode = 0) => ({ name, status, errorCode, bytesDownloaded: pieces.find((p) => p.pack === name)?.bytes ?? 0, totalBytes: 1 });

class FakeFile {
  uri: string;
  constructor(base: string | { uri: string }, name?: string) {
    const root = typeof base === "string" ? base : base.uri;
    this.uri = name ? `${root.replace(/\/$/, "")}/${name}` : root;
  }
  get name() {
    return this.uri.split("/").pop()!;
  }
  get exists() {
    return disk.has(clean(this.uri));
  }
  get size() {
    return size(disk.get(clean(this.uri)));
  }
  delete() {
    disk.delete(clean(this.uri));
  }
  async move(to: FakeFile) {
    await dead("rename");
    disk.set(clean(to.uri), disk.get(clean(this.uri))!);
    disk.delete(clean(this.uri));
    this.uri = to.uri;
  }
}

vi.stubGlobal("__DEV__", false);
vi.mock("expo-file-system", () => ({ File: FakeFile, Directory: FakeFile, Paths: { document: { uri: "file:///data/files" } }, DownloadTask: class {} }));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock("./paths", () => ({
  bundledModelFile: () => null,
  devFallbackFile: () => ({ exists: false }),
  fileSize: (f: FakeFile) => (f.exists ? f.size : 0),
  modelFile: (name: string) => new FakeFile(`file://${VAULT}`, name),
  partialFile: (name: string) => new FakeFile(`file://${VAULT}`, `${name}.part`),
  safeDelete: (f: FakeFile) => f.exists && f.delete(),
  vaultDir: () => ({ uri: `file://${VAULT}/`, list: () => [...disk.keys()].filter((k) => k.startsWith(VAULT)).map((k) => new FakeFile(`file://${k}`)) }),
}));
vi.mock("../../modules/asset-packs", () => ({
  AssetPackStatus: S,
  AssetPackErrorCode: { INSUFFICIENT_STORAGE: -10, NETWORK_ERROR: -6 },
  isApkPack: () => false,
  copyApkAsset: async () => 0,
  hasAssetPacks: () => true,
  getPackPath: (pack: string) => ([...disk.keys()].some((k) => k.startsWith(`${PLAY}/${pack}/`)) ? `${PLAY}/${pack}` : null),
  linkInto: () => null,
  adoptInto: async () => null,
  addPackListener: (l: (s: unknown) => void) => {
    listeners.add(l);
    return { remove: () => listeners.delete(l) };
  },
  fetchPack: async (name: string) => {
    await dead(`fetch ${name}`);
    const answer = answers.get(name);
    answers.delete(name);
    if (answer) return packState(name, answer.status, answer.errorCode);
    if (open.has(name)) return packState(name, S.WAITING_FOR_WIFI);
    const piece = pieces.find((p) => p.pack === name)!;
    put(`${PLAY}/${name}/${piece.file}`, [{ of: name, bytes: piece.bytes }]);
    await dead(`fetched ${name}`);
    return packState(name, S.COMPLETED);
  },
  getPackState: async (name: string) => packState(name, [...disk.keys()].some((k) => k.startsWith(`${PLAY}/${name}/`)) ? S.COMPLETED : open.has(name) ? S.WAITING_FOR_WIFI : S.NOT_INSTALLED),
  cancelPack: (name: string) => void log.push(`cancel ${name}`),
  removePack: async (name: string) => {
    await dead(`remove ${name}`);
    for (const k of [...disk.keys()]) if (k.startsWith(`${PLAY}/${name}/`)) disk.delete(k);
  },
  showPackConfirmation: async () => {
    log.push("dialog");
    return dialog;
  },
  appendPiece: async (source: string, dest: string, at: number) => {
    const piece = disk.get(source)!;
    const name = piece[0]!.of;
    const before = cut(disk.get(dest) ?? [], at);
    if (size(before) < at) throw new Error("the file ends before the piece starts");
    put(dest, [...before, { of: name, bytes: Math.floor(size(piece) / 2) }]);
    await dead(`half of ${name}`);
    if (used() + size(piece) / 2 > capacity) {
      put(dest, before);
      throw new Error("write failed: ENOSPC (No space left on device)");
    }
    put(dest, [...before, ...piece]);
    await dead(`joined ${name}`);
    return size(disk.get(dest));
  },
}));
vi.mock("./record", () => ({ readRecord: () => structuredClone(record), writeRecord: (r: VaultRecord) => void (record = structuredClone(r)) }));
vi.mock("./device", () => ({ readDevice: () => ({ os: "android", chip: "mid", ramGB: ram, chipName }), freeDiskBytes: () => Math.min(capacity, 64 * GB) - used() }));
const networkWatchers = new Set<() => void>();
vi.mock("./network", () => ({
  networkKind: async () => network,
  onNetworkChange: (l: () => void) => {
    networkWatchers.add(l);
    return () => void networkWatchers.delete(l);
  },
}));
vi.mock("./hash", () => ({
  fileSha256: async (f: FakeFile) => {
    log.push("hash");
    const whole = JSON.stringify(disk.get(clean(f.uri))) === JSON.stringify(pieces.map((p) => ({ of: p.pack, bytes: p.bytes })));
    return f.name === old.file ? old.sha256 : whole && goodSum ? model.sha256 : "another sum";
  },
}));
vi.mock("../licence/devFlags", () => ({ devBuild: () => false }));
vi.mock("../services/storageFull", () => ({ reportStorageFull: () => undefined }));

const { VaultStore } = await import("./store");
const settle = async (): Promise<void> => {
  for (let i = 0; i < 60; i++) await Promise.resolve();
};
const start = async () => {
  const vault = new VaultStore();
  await vault.ready();
  await settle();
  return vault;
};
type Vault = Awaited<ReturnType<typeof start>>;
const kind = (v: Vault) => v.state(model.id).kind;
const partOnDisk = () => size(disk.get(`${VAULT}/${model.file}.part`));

beforeEach(() => {
  disk.clear();
  listeners.clear();
  answers.clear();
  open.clear();
  log.length = 0;
  dieAt = null;
  capacity = Infinity;
  peak = 0;
  ram = 8;
  chipName = "Snapdragon 8 Gen 2";
  network = "wifi";
  dialog = 1;
  goodSum = true;
  at = {};
  record = { version: 1, installs: {}, imports: {}, hf: {}, downloads: {}, swept: 3 } as VaultRecord;
});

describe("a writer that comes in three packs", () => {
  it("arrives whole behind one bar that never goes back, and leaves nothing of itself in Play", async () => {
    const v = await start();
    const bar: number[] = [];
    v.subscribe(() => {
      const s = v.state(model.id);
      if (s.kind !== "delivering" || !s.total) return;
      expect(s.total).toBe(model.bytes);
      bar.push(s.bytes);
    });
    expect((await v.install(model.id, TAP)).kind).toBe("ready");
    expect(bar.length).toBeGreaterThan(0);
    expect([...bar].sort((a, b) => a - b)).toEqual(bar);
    await settle();
    expect([...disk.keys()]).toEqual([`${VAULT}/${model.file}`]);
    expect(size(disk.get(`${VAULT}/${model.file}`))).toBe(model.bytes);
  });

  it("never needs more room than the model and one pack", async () => {
    const v = await start();
    await v.install(model.id, TAP);
    expect(peak).toBeLessThanOrEqual(model.bytes + pieces[0]!.bytes);
  });

  it("asks for the next pack only after the last one is in place and out of Play", async () => {
    const v = await start();
    await v.install(model.id, TAP);
    const when = (step: string) => log.indexOf(step);
    expect(when(`remove ${ONE}`)).toBeGreaterThan(when(`joined ${ONE}`));
    expect(when(`fetch ${TWO}`)).toBeGreaterThan(when(`remove ${ONE}`));
    expect(when(`fetch ${THREE}`)).toBeGreaterThan(when(`remove ${TWO}`));
  });

  const steps = pieces.flatMap(({ pack }) => [`fetch ${pack}`, `fetched ${pack}`, `half of ${pack}`, `joined ${pack}`, `remove ${pack}`]);
  it.each([...steps, "rename"])("killed at '%s': one tap later the model is whole, and no finished pack was fetched twice", async (step) => {
    const v = await start();
    dieAt = step;
    void v.install(model.id, TAP);
    await settle();
    expect(dieAt).toBeNull();
    const doneBefore = log.filter((l) => l.startsWith("fetched ")).map((l) => l.slice(8));

    log.length = 0;
    const again = await start();
    const s = again.state(model.id);
    if (s.kind === "delivering") {
      expect(s.paused).toBe(true);
      expect(s.bytes).toBeGreaterThan(0);
      await again.resume(model.id, TAP);
    } else if (s.kind !== "ready") await again.install(model.id, TAP);
    expect(kind(again)).toBe("ready");
    expect(log.filter((l) => l.startsWith("fetch ")).map((l) => l.slice(6))).toEqual(pieces.map((p) => p.pack).filter((p) => !doneBefore.includes(p)));
  });

  it("killed with every byte on the phone: finishes by itself, with nothing asked of Play", async () => {
    const v = await start();
    dieAt = `half of ${THREE}`;
    void v.install(model.id, TAP);
    await settle();
    log.length = 0;
    expect(kind(await start())).toBe("ready");
    expect(log.some((l) => l.startsWith("fetch "))).toBe(false);
  });

  it("killed with packs still to come: waits for the user's Resume and downloads nothing by itself", async () => {
    const v = await start();
    dieAt = `fetch ${TWO}`;
    void v.install(model.id, TAP);
    await settle();
    log.length = 0;
    const again = await start();
    expect(again.state(model.id)).toMatchObject({ kind: "delivering", paused: true, bytes: pieces[0]!.bytes, total: model.bytes });
    await again.requestKnownPacks();
    await settle();
    expect(log.some((l) => l.startsWith("fetch "))).toBe(false);
  });

  it("a wrong sum is never used: the file goes, and a new download starts from the first pack", async () => {
    const v = await start();
    goodSum = false;
    expect((await v.install(model.id, TAP)).kind).toBe("corrupt");
    expect(v.activeModel()).toBeNull();
    await settle();
    expect([...disk.keys()]).toEqual([]);
    goodSum = true;
    log.length = 0;
    expect((await v.install(model.id, TAP)).kind).toBe("ready");
    expect(log).toContain(`fetch ${ONE}`);
  });

  it("a disk that fills while a pack is put in place says how much to free, keeps the whole packs, and goes on from there", async () => {
    const v = await start();
    at = { [`fetched ${TWO}`]: () => (capacity = 2.5 * GB) };
    const s = await v.install(model.id, TAP);
    expect(s.kind).toBe("needs-space");
    expect(partOnDisk()).toBe(pieces[0]!.bytes);
    capacity = Infinity;
    log.length = 0;
    v.recheckSpace();
    expect((await v.install(model.id, TAP)).kind).toBe("ready");
    expect(log.filter((l) => l.startsWith("fetch "))).toEqual([`fetch ${THREE}`]);
  });

  it("asks for the room it needs before the first byte, and for less once a pack is in place", async () => {
    capacity = 5 * GB;
    const v = await start();
    const s = await v.install(model.id, TAP);
    expect(s).toMatchObject({ kind: "needs-space" });
    expect(log.some((l) => l.startsWith("fetch "))).toBe(false);
    if (s.kind === "needs-space") expect(s.requiredBytes).toBeGreaterThanOrEqual(model.bytes + pieces[0]!.bytes);
    put(`${VAULT}/${model.file}.part`, [{ of: ONE, bytes: pieces[0]!.bytes }]);
    capacity = 5.7 * GB;
    v.recheckSpace();
    expect((await v.install(model.id, TAP)).kind).toBe("ready");
  });

  it("a lost connection keeps what came and goes on by itself", async () => {
    const v = await start();
    answers.set(TWO, { status: S.FAILED, errorCode: -6 });
    network = "none";
    const installing = v.install(model.id, TAP);
    await settle();
    expect(v.state(model.id)).toMatchObject({ kind: "delivering", waitingForNetwork: true, bytes: pieces[0]!.bytes });
    network = "wifi";
    for (const l of networkWatchers) l();
    expect((await installing).kind).toBe("ready");
    expect(log.filter((l) => l === `fetch ${ONE}`)).toHaveLength(1);
  });

  it("Cancel in the middle gives every byte back, and a later Download works", async () => {
    const v = await start();
    open.add(TWO);
    const installing = v.install(model.id, TAP);
    await settle();
    expect(partOnDisk()).toBe(pieces[0]!.bytes);
    await v.cancel(model.id);
    expect((await installing).kind).toBe("not-installed");
    await settle();
    expect(used()).toBe(0);
    open.clear();
    expect((await v.install(model.id, TAP)).kind).toBe("ready");
  });

  it("Cancel while a pack is being put in place waits for the disk, then gives every byte back", async () => {
    const v = await start();
    at = { [`half of ${TWO}`]: () => void v.cancel(model.id) };
    expect((await v.install(model.id, TAP)).kind).toBe("not-installed");
    await settle();
    expect(log).toContain(`joined ${TWO}`);
    expect(used()).toBe(0);
    expect(kind(await start())).toBe("not-installed");
  });

  it("Cancel on a download that was already stopped gives its bytes back too", async () => {
    const v = await start();
    dieAt = `fetch ${TWO}`;
    void v.install(model.id, TAP);
    await settle();
    const again = await start();
    await again.cancel(model.id);
    expect(kind(again)).toBe("not-installed");
    expect(used()).toBe(0);
  });

  it("a No to mobile data for the second pack keeps the first and offers Resume", async () => {
    const v = await start();
    answers.set(TWO, { status: S.REQUIRES_USER_CONFIRMATION });
    dialog = 0;
    const s = await v.install(model.id, TAP);
    expect(s).toMatchObject({ kind: "delivering", paused: true, bytes: pieces[0]!.bytes });
    expect((await v.resume(model.id, TAP)).kind).toBe("ready");
  });

  it("a second tap while a pack waits for Wi-Fi asks Play again and does not start a second download", async () => {
    const v = await start();
    open.add(TWO);
    const first = v.install(model.id, TAP);
    await settle();
    const asked = log.filter((l) => l === "dialog").length;
    const second = v.install(model.id, TAP);
    await settle();
    expect(log.filter((l) => l === "dialog").length).toBe(asked + 1);
    open.clear();
    put(`${PLAY}/${TWO}/${pieces[1]!.file}`, [{ of: TWO, bytes: pieces[1]!.bytes }]);
    for (const l of [...listeners]) l(packState(TWO, S.COMPLETED));
    await Promise.all([first, second]);
    expect(kind(v)).toBe("ready");
    expect(log.filter((l) => l === `joined ${TWO}`)).toHaveLength(1);
  });

  it("an unfinished download of a model this phone is no longer offered goes on the next start", async () => {
    const v = await start();
    dieAt = `fetch ${TWO}`;
    void v.install(model.id, TAP);
    await settle();
    ram = 6;
    const again = await start();
    expect(kind(again)).toBe("not-installed");
    expect(used()).toBe(0);
  });

  it("a phone that has its file keeps it when a later version would offer another, and is shown no second download", async () => {
    const chats = (v: Vault) => v.offered().filter((m) => m.role === "chat").map((m) => m.id);
    const v = await start();
    await v.install(model.id, TAP);
    chipName = null;
    const later = await start();
    expect(later.activeModel()?.model.id).toBe(model.id);
    expect(chats(later)).toEqual([model.id]);
    await later.remove(model.id);
    expect(chats(later)).toEqual(["writer-e2b"]);
  });
});

describe("a phone that already holds the earlier writer", () => {
  const withOld = () => {
    disk.set(`${VAULT}/${old.file}`, [{ of: "old", bytes: old.bytes }]);
    record.installs[old.id] = { file: old.file, bytes: old.bytes, sha256: old.sha256, via: "play", installedAt: 1 };
    record.defaultModelId = old.id;
  };

  it("keeps answering with it until the new one has started here once, then gives its bytes back", async () => {
    withOld();
    const v = await start();
    expect(v.activeModel()?.model.id).toBe(old.id);
    const installing = v.install(model.id, TAP);
    expect(v.activeModel()?.model.id).toBe(old.id);
    await installing;
    expect(v.activeModel()?.model.id).toBe(model.id);
    expect(v.state(old.id).kind).toBe("ready");
    v.markLoading(model.id, true);
    v.markLoading(model.id, false);
    await settle();
    expect(v.state(old.id).kind).toBe("not-installed");
    expect(disk.has(`${VAULT}/${old.file}`)).toBe(false);
    expect(v.offered().map((m) => m.id)).not.toContain(old.id);
  });

  it("a new one that cannot start leaves the earlier one alone", async () => {
    withOld();
    const v = await start();
    await v.install(model.id, TAP);
    v.markLoading(model.id, true);
    v.markLoading(model.id, false, false);
    await settle();
    expect(v.state(old.id).kind).toBe("ready");
    v.markLoading(model.id, true);
    const again = await start();
    expect(again.activeModel()?.model.id).toBe(old.id);
  });

  it("starting the earlier one deletes nothing", async () => {
    withOld();
    const v = await start();
    v.markLoading(old.id, true);
    v.markLoading(old.id, false);
    await settle();
    expect(v.state(old.id).kind).toBe("ready");
  });
});
