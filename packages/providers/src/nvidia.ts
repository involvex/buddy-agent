import type {ChatMessage, ProviderResponse} from '@buddy/shared'
import {ProviderError} from '@buddy/shared'
import {fetchOpenAICompatibleModels} from './openai-models.js'
import type {ProviderAdapter, ProviderCallOptions} from './types.js'

const BASE_URL = 'https://integrate.api.nvidia.com/v1'
const DEFAULT_MODEL = 'minimaxai/minimax-m2.7'

interface OpenAICompatibleResponse {
	choices?: {message?: {content?: string}}[]
	usage?: {prompt_tokens?: number; completion_tokens?: number}
}

export class NvidiaProvider implements ProviderAdapter {
	readonly id = 'nvidia'

	constructor(private readonly apiKey: string) {}

	async listModels(): Promise<string[]> {
		return fetchOpenAICompatibleModels(BASE_URL, this.apiKey)
	}

	async call(opts: ProviderCallOptions): Promise<ProviderResponse> {
		const start = Date.now()
		const model = opts.model ?? DEFAULT_MODEL

		const messages: ChatMessage[] = opts.systemPrompt
			? [{role: 'system', content: opts.systemPrompt}, ...opts.messages]
			: opts.messages

		const body = {
			model,
			messages,
			max_tokens: opts.maxTokens ?? 8192,
			temperature: opts.temperature ?? 1,
			top_p: 0.95,
			stream: false,
		}

		const res = await fetch(`${BASE_URL}/chat/completions`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${this.apiKey}`,
			},
			body: JSON.stringify(body),
		})

		if (!res.ok) {
			const text = await res.text().catch(() => res.statusText)
			throw new ProviderError('nvidia', `HTTP ${res.status}: ${text}`)
		}

		const responseJson: unknown = await res.json()
		const data = responseJson as OpenAICompatibleResponse

		const content = data.choices?.[0]?.message?.content ?? ''

		return {
			content,
			provider: 'nvidia',
			model,
			tokensInput: data.usage?.prompt_tokens,
			tokensOutput: data.usage?.completion_tokens,
			latencyMs: Date.now() - start,
		}
	}
}
