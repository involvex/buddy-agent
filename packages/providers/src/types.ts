import type { ChatMessage, ProviderResponse, TaskType } from "@buddy/shared";

export interface ProviderCallOptions {
  messages: ChatMessage[];
  taskType: TaskType;
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
}

/** Every provider adapter implements this contract. */
export interface ProviderAdapter {
  readonly id: string;
  call(options: ProviderCallOptions): Promise<ProviderResponse>;
}
