import type {ChatMessage, ProviderResponse, TaskType} from '@buddy/shared'

export interface ProviderCallOptions {
	messages: ChatMessage[]
	taskType: TaskType
	systemPrompt?: string
	maxTokens?: number
	temperature?: number
	enableSearch?: boolean // when true, Gemini uses Google Search grounding
	model?: string // runtime model override (per-user preference)
}

/** Every provider adapter implements this contract. */
export interface ProviderAdapter {
	readonly id: string
	call(options: ProviderCallOptions): Promise<ProviderResponse>
	/** Optional: fetch live model IDs from the provider endpoint. */
	listModels?(): Promise<string[]>
}
