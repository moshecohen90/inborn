import type { Usage } from "@inborn/core";

export interface AnswerCost {
  nCtx: number;
  usage: Usage;
}

let last: AnswerCost | null = null;

/** The latest answer's token and speed counts, kept in memory for About's technical details. */
export const noteAnswerCost = (cost: AnswerCost): void => void (last = cost);
export const lastAnswerCost = (): AnswerCost | null => last;
