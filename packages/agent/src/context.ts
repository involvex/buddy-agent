import type { ChatMessage, IncomingMessage } from "@buddy/shared";
import type { SearchResult } from "@buddy/memory";

export interface ContextWindow {
  systemPrompt: string;
  messages: ChatMessage[];
}

const BASE_SYSTEM = `You are Buddy, a highly capable personal AI assistant.
You are friendly, direct, and efficient.
You remember details shared in previous conversations and use them proactively.
Never claim you cannot remember — check the [Memory] facts provided.
Keep responses concise unless depth is explicitly requested.`;

/**
 * Build the context window sent to the AI provider.
 * Injects relevant facts from SuperMemory and the session message history.
 */
export function buildContext(
  incoming: IncomingMessage,
  history: ChatMessage[],
  facts: SearchResult[],
  displayName?: string,
): ContextWindow {
  const memSection =
    facts.length > 0
      ? "\n[Memory — relevant facts about the user]\n" +
        facts.map((f) => `• ${f.content}`).join("\n")
      : "";

  const userSection = displayName ? `\nUser name: ${displayName}` : "";

  const systemPrompt = `${BASE_SYSTEM}${userSection}${memSection}`;

  // Keep up to last 20 messages from session history.
  const trimmedHistory = history.slice(-20);

  const messages: ChatMessage[] = [
    ...trimmedHistory,
    { role: "user", content: incoming.text },
  ];

  return { systemPrompt, messages };
}
