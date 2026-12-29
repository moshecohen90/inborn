import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { addEventListener, getLinkingURL } from "expo-linking";
import { ShareIntentModule, useShareIntent } from "expo-share-intent";
import { isShareHandoffPath, parseSharePayload, type SharePayload } from "@inborn/core";

/** iOS (spec §7.7, S43): the share extension stores the item in the App Group and opens `inborn://dataUrl=…`; expo-share-intent reads it back here. */
export function useShareTarget(onSharePayload: (payload: SharePayload) => void): void {
  const handler = useRef(onSharePayload);
  handler.current = onSharePayload;
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({ resetOnBackground: false, disabled: false, debug: false });
  useEffect(() => {
    if (!hasShareIntent) return;
    const payload = parseSharePayload(shareIntent);
    resetShareIntent();
    if (payload) handler.current(payload);
  }, [hasShareIntent, shareIntent, resetShareIntent]);
  /* The library reads for a new address or when the app comes forward. Every file has the same address, so a second one shared to an app already in front (side by side on an iPad) is neither. */
  useEffect(() => {
    let last = getLinkingURL();
    const links = addEventListener("url", ({ url }) => {
      if (url === last && isShareHandoffPath(url) && AppState.currentState === "active") void ShareIntentModule?.getShareIntent(url);
      last = url;
    });
    return () => links.remove();
  }, []);
}

/* iOS has no PROCESS_TEXT: the extension cannot write back into another app. */
export const finishProcessText = (_text: string | null): boolean => false;
