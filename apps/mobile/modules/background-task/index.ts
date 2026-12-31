import { requireOptionalNativeModule } from "expo";

interface NativeBackgroundTask {
  begin(name: string): number;
  end(token: number): void;
  addListener?(event: "onExpire", listener: (e: { token: number }) => void): { remove(): void };
}

const native = requireOptionalNativeModule<NativeBackgroundTask>("BackgroundTask");

/** What the device guard needs from the platform; `begin` returns -1 when the OS grants nothing. */
export interface BackgroundTaskApi {
  begin(name: string): number;
  end(token: number): void;
}

/**
 * iOS only (spec §10.3 #21): asks UIApplication for wall-clock time so an answer that is still streaming survives the
 * app leaving the screen. Android keeps the process scheduled without one and ships no foreground service for 1.0
 * (docs/engineering-log.md "Fixes round 27"), and the browser has nothing of the kind, so this is a no-op on both.
 */
export const backgroundTask: BackgroundTaskApi = {
  begin: (name) => native?.begin(name) ?? -1,
  end: (token) => native?.end(token),
};

/** iOS is about to reclaim the hold: the caller must stop generating now rather than be killed. */
export function onBackgroundTaskExpire(listener: (token: number) => void): () => void {
  const sub = native?.addListener?.("onExpire", (e) => listener(e.token));
  return () => sub?.remove();
}
