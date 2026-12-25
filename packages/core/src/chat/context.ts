import type { Tier } from "../catalog/types";
import type { Message } from "../llm/types";
import { familySafeLine } from "./contentSafety";
import { ASSISTANT_LINE, SAFETY_BASELINE } from "./personas";
import { isAcknowledgement, type PlainChatKind } from "./smallTalk";
import type { ChatMessage } from "./types";

/** Tokens kept free for the reply; generation stops there anyway (§10.5 #39: max tokens with "continue"). */
export const REPLY_RESERVE_TOKENS = 512;
/** What a turn keeps free for its answer: the planned length, never less than the default reserve. */
export const replyReserve = (maxTokens: number): number => Math.max(REPLY_RESERVE_TOKENS, maxTokens);
/** Per-message overhead of the chat template (role tags, separators). */
const MESSAGE_OVERHEAD = 4;

/**
 * Cheap token estimate, calibrated for Qwen-style BPE: ~4 chars per token for Latin text, ~2 for
 * Hebrew/Arabic/Cyrillic, ~1.3 for CJK. Exact counts come back from the engine (`usage`) and recalibrate.
 */
export function estimateTokens(text: string, scale = 1): number {
  if (!text) return 0;
  let latin = 0;
  let dense = 0;
  let cjk = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x0400) latin++;
    else if ((c >= 0x3000 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff)) cjk++;
    else dense++;
  }
  return Math.ceil((latin / 4 + dense / 2 + cjk / 1.3) * scale);
}

export interface SystemPromptParts {
  /** "Answer in Hebrew" style hint (§10.5 #40). */
  languageHint?: string | undefined;
  baseline?: string | undefined;
  /** How long this one answer should be (`planAnswerLength`); it goes last, nearest the question. */
  length?: string | undefined;
}

/** Layers: safety baseline → what it is → language hint → answer length. Empty parts vanish. */
export function composeSystemPrompt(parts: SystemPromptParts): string {
  return [parts.baseline, ASSISTANT_LINE, parts.languageHint, parts.length?.trim()].filter(Boolean).join("\n\n");
}

export interface TurnPromptParts extends SystemPromptParts {
  familySafe: boolean;
  /** Catalog tier of the model answering; undefined for an imported file or a browser's built-in model. */
  tier: Tier | undefined;
  /** The user's turn is a thanks or a greeting, or a short follow-up about the previous answer (`plainChatKind`). */
  plainChat?: PlainChatKind | null | undefined;
}

/* Round 133B: told nothing, Instant answered "thank you" with "I will try to answer your question again soon". */
export const SMALL_TALK_LINE =
  "The user's last message is small talk, not a question about the files: reply in one or two short, friendly sentences from the conversation and do not describe or mention the files.";

/* Round 134A: under the small-talk line Instant answered "shorter" with "You're welcome!" and "And now" with an offer it made up. */
export const FOLLOW_UP_LINE =
  "The user's last message is a short follow-up about your previous answer: apply this to your previous answer, using the conversation (make it shorter or longer, continue it, translate it, turn it into a list, rephrase it, add detail) and do not search or describe the files again. If the follow-up is unclear, or asks to go on when there is nothing left to continue, ask in one short sentence what they would like next instead of offering something new.";

/**
 * The conversation a follow-up is answered from: the thanks and greetings after the last real answer are left out, with
 * their replies, so the answer the model reworks is the one it sees last (round 134G: "shorter" after "Thanks" →
 * "You're welcome" got "You're welcome! Enjoy your day."). Unchanged when nothing real was answered yet.
 */
export function followUpWindow<M extends Pick<Message, "role" | "content">>(messages: readonly M[]): M[] {
  const last = messages.map((m) => m.role).lastIndexOf("user");
  if (last < 0) return [...messages];
  const drop = new Set<number>();
  const before = (i: number): number => {
    while (i >= 0 && messages[i]!.role === "system") i--;
    return i;
  };
  for (let a = before(last - 1); a > 0 && messages[a]!.role === "assistant"; ) {
    const u = before(a - 1);
    const turn = messages[u];
    if (!turn || turn.role !== "user" || !isAcknowledgement(turn.content)) break;
    drop.add(a).add(u);
    a = before(u - 1);
  }
  const kept = messages.filter((_, i) => !drop.has(i));
  return kept.slice(0, kept.map((m) => m.role).lastIndexOf("user")).some((m) => m.role === "assistant") ? kept : [...messages];
}

/**
 * The conversation the model sees without the app's own replies that `isAppAnswer` names (`isAppDecline` in @inborn/i18n)
 * and the questions they answered: replayed as the model's turns, three "out of reach" cards made Fast decline sleep tips (F464).
 */
export function withoutAppAnswers<M extends Pick<Message, "role" | "content">>(messages: readonly M[], isAppAnswer: (content: string) => boolean): M[] {
  const drop = new Set<number>();
  messages.forEach((m, i) => {
    if (m.role !== "assistant" || !isAppAnswer(m.content)) return;
    drop.add(i);
    if (messages[i - 1]?.role === "user") drop.add(i - 1);
  });
  return drop.size ? messages.filter((_, i) => !drop.has(i)) : [...messages];
}

/** The answer a follow-up reworks:the last answer of its window, past any thanks; null when the follow-up opens the chat. */
export function reworkedAnswer<M extends Pick<Message, "role" | "content">>(messages: readonly M[]): M | null {
  const window = followUpWindow(messages);
  for (let i = window.map((m) => m.role).lastIndexOf("user") - 1; i >= 0; i--) {
    if (window[i]!.role === "assistant") return window[i]!;
    if (window[i]!.role === "user") return null;
  }
  return null;
}

export const PLAIN_CHAT_LINES: Readonly<Record<PlainChatKind, string>> = { acknowledgement: SMALL_TALK_LINE, "follow-up": FOLLOW_UP_LINE };

/** Every chat turn's system prompt; the family-safe line, when there is one, is its last sentence. */
export function turnSystemPrompt(p: TurnPromptParts): string {
  const body = composeSystemPrompt({ ...p, baseline: p.baseline ?? SAFETY_BASELINE });
  const answered = p.plainChat ? `${body}\n\n${PLAIN_CHAT_LINES[p.plainChat]}` : body;
  const line = familySafeLine(p);
  return line ? `${answered}\n\n${line}` : answered;
}

export interface BudgetInput {
  system: string;
  summary?: string | undefined;
  /** The chat's messages, oldest first; the summary replaces everything up to and including `summaryUpTo`. */
  messages: readonly Pick<ChatMessage, "id" | "role" | "content">[];
  summaryUpTo?: string | undefined;
  nCtx: number;
  reserve?: number;
  /** Calibration factor from the last measured prompt (actual / estimated). */
  scale?: number;
}

export interface Budget {
  messages: Message[];
  /** Estimated prompt tokens of `messages`. */
  used: number;
  /** nCtx minus the reply reserve. */
  budget: number;
  /** used / nCtx, 0–1+. */
  fullness: number;
  /** Turns that did not fit and were left out (oldest first). */
  dropped: number;
}

/** Newest-first packing: the system prompt and the last turn always go in; older turns until the budget is spent. */
export function buildPrompt(input: BudgetInput): Budget {
  const scale = input.scale ?? 1;
  const reserve = input.reserve ?? REPLY_RESERVE_TOKENS;
  const budget = Math.max(0, input.nCtx - reserve);
  const cost = (m: Message) => estimateTokens(m.content, scale) + MESSAGE_OVERHEAD;
  const head: Message[] = [];
  if (input.system.trim()) head.push({ role: "system", content: input.system.trim() });
  let from = 0;
  if (input.summaryUpTo) {
    const at = input.messages.findIndex((m) => m.id === input.summaryUpTo);
    if (at >= 0) from = at + 1;
  }
  if (input.summary && from > 0) head.push({ role: "system", content: `Summary of the conversation so far:\n${input.summary.trim()}` });
  let used = head.reduce((n, m) => n + cost(m), 0);
  const tail: Message[] = [];
  const candidates = input.messages.slice(from).filter((m) => m.role !== "system");
  for (let i = candidates.length - 1; i >= 0; i--) {
    const src = candidates[i]!;
    const m: Message = { role: src.role, content: src.content };
    const c = cost(m);
    if (tail.length && used + c > budget) break;
    tail.unshift(m);
    used += c;
  }
  return { messages: [...head, ...tail], used, budget, fullness: input.nCtx > 0 ? used / input.nCtx : 0, dropped: candidates.length - tail.length };
}

/** actual / estimated, clamped so one odd measurement cannot swing the estimate wildly. */
export function calibrate(estimated: number, actual: number, previous = 1): number {
  if (estimated <= 0 || actual <= 0) return previous;
  const ratio = actual / estimated;
  const blended = previous * 0.5 + ratio * 0.5;
  return Math.min(3, Math.max(0.33, blended));
}
