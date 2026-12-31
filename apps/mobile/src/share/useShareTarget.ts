import type { SharePayload } from "@inborn/core";

/** Sharing into the app is a phone feature. Nothing is read from the address: a question in a link would reach the server that serves the page. */
export function useShareTarget(_onShare: (payload: SharePayload) => void): void {}

export const finishProcessText = (_text: string | null): boolean => false;
