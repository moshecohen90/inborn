export { getRecordings, useRecordings } from "./current";

/** Web and desktop have no recorder: the chat stays their home. */
export async function openRecordings(): Promise<boolean> {
  return true;
}
export async function closeRecordings(): Promise<void> {}
