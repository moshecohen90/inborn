import type { RecordingPaper, TextPiece } from "@inborn/core";

export interface PagePicture {
  uri: string;
  /** Width / height. */
  ratio: number;
  /** What is printed where; on a photo this reads the page again, so only ask when a sentence has to be found. */
  pieces(): Promise<TextPiece[]>;
  /** The screen is done with it. */
  drop(): void;
}

/** Papers are kept on phones only. */
export function openPage(_paper: RecordingPaper, _index: number, _path: string): Promise<PagePicture> {
  return Promise.reject(new Error("no papers here"));
}
