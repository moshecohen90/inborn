import { formatModelBytes, type RoomNote } from "@inborn/core";

/** `models.roomNote` for every surface that names the recommendation: the model the space ruled out, what it needs, what is free, and the pick. */
export const roomNoteParams = (note: RoomNote): Record<string, string> => ({
  model: note.skipped.name,
  needed: formatModelBytes(note.neededBytes),
  free: formatModelBytes(note.freeBytes),
  picked: note.picked.name,
});
