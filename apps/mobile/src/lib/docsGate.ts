import { plainChatKind, type FileSection, type WholeFilePlan } from "@inborn/core";

/**
 * What a chat turn does about attached documents, decided before anything reaches the model: with a file
 * attached the answer comes from the file or says it is not there.
 *
 * `retrieve` alone may search: with nothing indexed attached to this chat, `DocumentLibrary.ask` would widen the
 * search to the whole library, which is not what the user attached (QA F34).
 */
export type DocsTurn = { kind: "retrieve" } | { kind: "wait" } | { kind: "refuse"; messageKey: RefusalKey } | { kind: "model" };

export type RefusalKey = "documents.notFound" | "documents.notRead" | "documents.searchFailed" | "documents.noText";

/** Why the attached documents have nothing to search although none of them is still being read. */
export type AttachmentBlock = "no-text" | null;

export interface DocsTurnInput {
  /** The chat has at least one attached document, indexed or not. */
  hasAttachment: boolean;
  /** At least one attached document has passages to search. */
  hasIndex: boolean;
  /** At least one attached document is queued or still being read. */
  indexing?: boolean;
  /** Set once nothing is being read any more and there is still no index. */
  blocked?: AttachmentBlock;
  /** The turn is about the conversation, not the files (`isPlainChatTurn`): plain chat, nothing to search. */
  smallTalk?: boolean;
}

/* Read to the end and it carried no text: an unreadable scan, which a model will happily improvise around (QA F302). */
const refusalFor = (blocked: AttachmentBlock): RefusalKey => (blocked === "no-text" ? "documents.noText" : "documents.notRead");

/* Round 134K: the sheet is "Ask about N documents" with no history, so with no passage the model has nothing to add. */
export function askSheetRoute({ noAnswer, usedPassages }: { noAnswer: boolean; usedPassages: number }): "not-found" | "answer" {
  return noAnswer || usedPassages === 0 ? "not-found" : "answer";
}

/** The line the sheet shows instead of a model call when no passage was kept: the opener the model was told to start with. */
export const sheetNotFoundLine = (t: (key: string) => string, droppedForBudget: number): string =>
  droppedForBudget > 0 ? t("documents.opener.nothingFits") : t("documents.opener.nothingRelevant");

/** Round 134D: the sheet keeps no history, so a thanks or a follow-up ("And now") gets one plain line instead of a search. */
export const sheetPlainLine = (t: (key: string) => string, text: string): string | null => {
  const kind = plainChatKind(text);
  return kind === "acknowledgement" ? t("documents.ask.thanks") : kind === "follow-up" ? t("documents.ask.oneQuestion") : null;
};

/* "The report states…" with no passage in the prompt can only be invented (round 130); a denial ("does not mention") is not a claim. */
const FILE_CLAIM = /\b(?:the|this|that|your|my)\s+(?:provided\s+|attached\s+)?(?:report|document|file|handbook|manual|pdf|page|text|passage|guide)s?\s+(?:clearly\s+|also\s+|only\s+|do\s+|does\s+)?(?:states|says|indicates|outlines|specifies|describes|explains|notes|lists|shows|recommends|contains|provides|mentions|mention|highlights|suggests|was\s+(?:written|authored|published))\b(?!\s+(?:no|nothing|none)\b)/i;

const OPENS_WITH_DENIAL = /^[^.!?]*\b(?:don't|do not|doesn't|does not)\s+mention\b/i;

/** An answer that tells what the attached files say although no passage of them reached the model. English only. */
export const claimsFileContent = (answer: string): boolean => FILE_CLAIM.test(answer) && !OPENS_WITH_DENIAL.test(answer);

/** The line under a summary that says how much of the file it read (round 132): all of it, or the first pages of a longer one. */
export const summaryScope = (t: (key: string, values?: Record<string, unknown>) => string, plan: Pick<WholeFilePlan, "pagesRead" | "pagesTotal">): string =>
  plan.pagesRead >= plan.pagesTotal ? t("documents.summary.whole", { count: plan.pagesTotal }) : t("documents.summary.cut", { read: plan.pagesRead, count: plan.pagesTotal });

/** "Reading page 3 of 9…", or the span a section covers, while a summary reads the file. */
export const readingPagesLine = (t: (key: string, values?: Record<string, unknown>) => string, section: Pick<FileSection, "from" | "to">, of: number): string =>
  section.from === section.to ? t("documents.summary.readingPage", { page: section.from, count: of }) : t("documents.summary.readingPages", { from: section.from, to: section.to, count: of });

/**
 * A file the user attached is never silently dropped (QA F125/F126): while it is still being read the turn waits, and
 * once reading is over with nothing to search the turn says why. Answering from the weights with an attachment on
 * screen produced both "I don't see an attached photo" and an invented access code on the 6T.
 */
export function planDocsTurn({ hasAttachment, hasIndex, indexing = false, blocked = null, smallTalk = false }: DocsTurnInput): DocsTurn {
  if (smallTalk || !hasAttachment) return { kind: "model" };
  if (indexing) return { kind: "wait" };
  if (hasIndex) return { kind: "retrieve" };
  return { kind: "refuse", messageKey: refusalFor(blocked) };
}
