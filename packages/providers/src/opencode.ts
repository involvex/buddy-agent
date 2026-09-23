import type {ChatMessage, ProviderResponse} from '@buddy/shared'
import {ProviderError} from '@buddy/shared'
import {fetchOpenAICompatibleModels} from './openai-models.js'
import type {ProviderAdapter, ProviderCallOptions} from './types.js'

// OpenCode exposes an OpenAI-compatible /chat/completions endpoint.
// Set OPENCODE_BASE_URL in your env to override the default.
const DEFAULT_BASE_URL = 'https://opencode.ai/zen/v1'
const DEFAULT_MODEL = 'minimax-2.5-free'

interface OpenAICompatibleResponse {
	choices?: {message?: {content?: string}}[]
	usage?: {prompt_tokens?: number; completion_tokens?: number}
}

export class OpencodeProvider implements ProviderAdapter {
	readonly id = 'opencode'

	private readonly baseUrl: string

	constructor(
		private readonly apiKey: string,
		baseUrl?: string,
		private readonly model: string = DEFAULT_MODEL,
	) {
		this.baseUrl = (baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '')
	}

	async listModels(): Promise<string[]> {
		return fetchOpenAICompatibleModels(this.baseUrl, this.apiKey)
	}

	async call(opts: ProviderCallOptions): Promise<ProviderResponse> {
		const start = Date.now()
		const model = opts.model ?? this.model

		const messages: ChatMessage[] = opts.systemPrompt
			? [{role: 'system', content: opts.systemPrompt}, ...opts.messages]
			: opts.messages

		const body = {
			model,
			messages,
			max_tokens: opts.maxTokens ?? 1024,
			temperature: opts.temperature ?? 0.7,
		}

		const res = await fetch(`${this.baseUrl}/chat/completions`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${this.apiKey}`,
			},
			body: JSON.stringify(body),
		})

		if (!res.ok) {
			const text = await res.text().catch(() => res.statusText)
			throw new ProviderError('opencode', `HTTP ${res.status}: ${text}`)
		}

		const responseJson: unknown = await res.json()
		const data = responseJson as OpenAICompatibleResponse

		const content = data.choices?.[0]?.message?.content ?? ''

		return {
			content,
			provider: 'opencode',
			model,
			tokensInput: data.usage?.prompt_tokens,
			tokensOutput: data.usage?.completion_tokens,
			latencyMs: Date.now() - start,
		}
	}
}
