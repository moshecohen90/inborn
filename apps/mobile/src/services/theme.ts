import { useSyncExternalStore } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { dark, light, type Theme, type ThemeMode } from "@inborn/ui";
import { systemSchemeWatch } from "./systemScheme";

let override: ThemeMode = "auto";
const listeners = new Set<() => void>();

/**
 * The one theme source (QA B14): every surface resolves `override` first and the system scheme only under "auto".
 * Native `useColorScheme()` alone is not enough: on Android a uiMode change reports the system scheme even while
 * AppCompat holds the app in night mode, so screens reading it directly split from the ones reading the override.
 */
export function applyThemeMode(mode: ThemeMode): void {
  const changed = mode !== override;
  override = mode;
  if (changed) for (const l of listeners) l();
  if (typeof Appearance.setColorScheme === "function") Appearance.setColorScheme(mode === "auto" ? "unspecified" : mode);
}

export const themeMode = (): ThemeMode => override;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export type Scheme = "dark" | "light";

/* react-native-web's useColorScheme re-subscribes on every render and missed a live OS flip (W1): the page stayed dark. */
const webSystem =
  Platform.OS === "web" && typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? systemSchemeWatch(window.matchMedia("(prefers-color-scheme: dark)"))
    : null;
const noSubscribe = () => () => {};
const webSnapshot = () => webSystem?.get() ?? null;

/** "auto" is the phone's own setting; a phone that reports none gets the light theme. */
export const resolveScheme = (mode: ThemeMode, system: string | null | undefined): Scheme => (mode === "auto" ? (system === "dark" ? "dark" : "light") : mode);

/** Resolved scheme for hooks and for code that runs before React (the splash's first paint). */
export const currentScheme = (): Scheme => resolveScheme(override, webSystem?.get() ?? Appearance.getColorScheme());

export function useTheme(): { theme: Theme; scheme: Scheme } {
  const nativeSystem = useColorScheme();
  const webScheme = useSyncExternalStore(webSystem?.subscribe ?? noSubscribe, webSnapshot, webSnapshot);
  const system = webScheme ?? nativeSystem;
  const mode = useSyncExternalStore(subscribe, () => override, () => override);
  const scheme = resolveScheme(mode, system);
  return { theme: scheme === "light" ? light : dark, scheme };
}
