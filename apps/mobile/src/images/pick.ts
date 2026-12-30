/* The browser and the desktop app have no text reader for photos, so no photo is picked there. */
export type PhotoOutcome = { ok: true; uri: string } | { ok: false; reason: "cancelled" | "permission" | "failed" };

export const uprightPhoto = async (uri: string): Promise<string> => uri;
export const pickPhoto = async (_source: "library" | "camera"): Promise<PhotoOutcome> => ({ ok: false, reason: "failed" });

/** Older messages hold their photo as a data: URL. */
export const imageUri = (stored: string): string => stored;
