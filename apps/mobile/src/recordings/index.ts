export { getRecordings, useRecordings } from "./current";

/** Web and desktop have no recorder: the chat stays their home. */
export async function openRecordings(): Promise<void> {}
export async function closeRecordings(): Promise<void> {}
