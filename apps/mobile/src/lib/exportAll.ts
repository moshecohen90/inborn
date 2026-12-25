import { exportChat, type ChatStore, type ExportFile } from "@inborn/core";
import { modelNames } from "./models";

const RULE = "\n\n---\n\n";

/** Every saved chat in one Markdown file, with the facts and custom personas an older version stored. */
export async function exportAll(store: ChatStore, headings: { facts: string; personas: string }): Promise<ExportFile> {
  const parts: string[] = [];
  for (const chat of await store.listChats()) parts.push(exportChat(chat, await store.listMessages(chat.id), "markdown", { modelNames: modelNames(), reasoning: false }).body);
  const { facts, personas } = await store.library.savedNotes();
  if (facts.length) parts.push([`# ${headings.facts}`, facts.map((f) => `- ${f}`).join("\n")].join("\n\n"));
  if (personas.length) parts.push([`# ${headings.personas}`, ...personas.map((p) => [`## ${p.name}`, p.prompt].filter(Boolean).join("\n\n"))].join("\n\n"));
  return { filename: "inborn-chats.md", mimeType: "text/markdown", body: parts.join(RULE) };
}
