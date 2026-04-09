import type { ChatMessage, ProviderResponse, TaskType } from "@buddy/shared";

export interface ProviderCallOptions {
  messages: ChatMessage[];
  taskType: TaskType;
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
  enableSearch?: boolean; // when true, Gemini uses Google Search grounding
}

/** Every provider adapter implements this contract. */
export interface ProviderAdapter {
  readonly id: string;
  call(options: ProviderCallOptions): Promise<ProviderResponse>;
}
