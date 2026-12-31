import type { TransferRecord } from "@inborn/core";

/** What the proof ring shows: what was sent, whether something left that nobody asked for, and the download that was asked for. */
export interface Reading {
  /** Bytes since install, where the system counts them for the app (Android). Null = no such count, which is never shown as nothing. */
  sent: number | null;
  /** Downloads the app itself made since it was opened. */
  downloads: number;
  broken: boolean;
  /** The last download the person asked for since the app was opened. */
  asked: TransferRecord | null;
  /** One is running now. */
  fetching: boolean;
}

interface Counted {
  kind: "counter" | "log" | "none";
  measured: boolean;
  out: number;
}

/** The log is kept across launches, so what belongs to this run is told by its time. */
export function readProof(meter: Counted, log: readonly TransferRecord[], openedAt: number, fetching: boolean): Reading {
  const counted = meter.kind === "counter" && meter.measured;
  const mine = log.filter((r) => r.at >= openedAt && r.purpose === "model");
  return {
    sent: counted ? meter.out : null,
    downloads: mine.length,
    broken: counted ? meter.out > 0 : log.some((r) => r.purpose !== "model"),
    asked: mine.at(-1) ?? null,
    fetching,
  };
}
