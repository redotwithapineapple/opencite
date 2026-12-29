export type CachedChatMessage = { role: "user" | "assistant"; content: string };
export type CachedTask = "explain" | "equations" | "critique";

const sections = new Map<string, string>();
const chats = new Map<string, CachedChatMessage[]>();

const sectionKey = (paperId: string, task: CachedTask) => `${paperId}:${task}`;

export function getAiSection(paperId: string, task: CachedTask): string {
  return sections.get(sectionKey(paperId, task)) ?? "";
}

export function setAiSection(paperId: string, task: CachedTask, text: string): void {
  sections.set(sectionKey(paperId, task), text);
}

export function hasAiSection(paperId: string, task: CachedTask): boolean {
  return sections.has(sectionKey(paperId, task));
}

export function getAiChat(paperId: string): CachedChatMessage[] {
  return (chats.get(paperId) ?? []).map((m) => ({ ...m }));
}

export function setAiChat(paperId: string, messages: CachedChatMessage[]): void {
  chats.set(paperId, messages.map((m) => ({ ...m })));
}
