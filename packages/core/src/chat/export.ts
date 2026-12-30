import type { Chat, ChatMessage } from "./types";

export interface ExportFile {
  filename: string;
  mimeType: string;
  body: string;
}

export interface ExportOptions {
  /** Friendly model names by id (falls back to the id upper-cased). */
  modelNames?: Record<string, string>;
  /** Include reasoning blocks when present. */
  reasoning?: boolean;
  now?: number;
  appName?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function stamp(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Safe file stem: letters/digits of any script, spaces → dashes, capped. */
export function safeFilename(title: string, fallback = "chat"): string {
  const stem = title
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 48);
  return stem || fallback;
}

const modelName = (id: string | undefined, o: ExportOptions) => (id ? (o.modelNames?.[id] ?? id.toUpperCase()) : "");

/** IPTC's word for "made by a trained model", which programs read. */
export const AI_SOURCE = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";

/** EU AI Act Art. 50(2) marking (docs/legal/ai-act-notes.md): every export says, visibly, that the text is AI-generated. */
const AI_NOTICE = "Generated with Inborn (on-device AI). Verify before use.";

/** One chat as Markdown. */
export function exportChat(chat: Chat, messages: readonly ChatMessage[], options: ExportOptions = {}): ExportFile {
  const stem = safeFilename(chat.title);
  const turns = messages.filter((m) => m.role === "user" || m.role === "assistant");
  const md = [
    "---",
    "ai_generated: true",
    `generator: ${options.appName ?? "Inborn"}`,
    `model: ${modelName(chat.modelId, options)}`,
    `generated_at: ${new Date(options.now ?? Date.now()).toISOString()}`,
    `digital_source_type: ${AI_SOURCE}`,
    "---",
    `# ${chat.title || "Chat"}`,
    "",
    `_${stamp(chat.createdAt)} · ${modelName(chat.modelId, options)} · on-device_`,
    "",
    `_${AI_NOTICE}_`,
    "",
  ];
  for (const m of turns) {
    md.push(`## ${m.role === "user" ? "You" : modelName(m.modelId ?? chat.modelId, options) || "Assistant"}`, "");
    if (options.reasoning && m.reasoning) md.push("<details><summary>Reasoning</summary>", "", m.reasoning.trim(), "", "</details>", "");
    md.push(m.content.trim(), "");
    if (m.stopped) md.push("_Stopped_", "");
  }
  return { filename: `${stem}.md`, mimeType: "text/markdown", body: md.join("\n") };
}
