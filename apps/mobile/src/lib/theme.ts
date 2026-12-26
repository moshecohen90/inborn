import { useWindowDimensions } from "react-native";
import type { Theme } from "@inborn/ui";
import { useTheme as useResolvedTheme } from "../services/theme";

/** Same source as the shell (services/theme): the Settings override first, the system scheme only under "auto". */
export function useTheme(): Theme {
  return useResolvedTheme().theme;
}

/** Text-size multiplier (Android font scale / iOS Dynamic Type); layout heights scale with it, never clip. */
export function useFontScale(): number {
  return useWindowDimensions().fontScale || 1;
}

/** Text so large that a label and its buttons no longer share a line. */
export const useLargeText = (): boolean => useFontScale() > 1.15;
