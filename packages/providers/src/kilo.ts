import type {ChatMessage, ProviderResponse} from '@buddy/shared'
import {ProviderError} from '@buddy/shared'
import {fetchOpenAICompatibleModels} from './openai-models.js'
import type {ProviderAdapter, ProviderCallOptions} from './types.js'

const BASE_URL = 'http://api.kilo.ai/api/gateway'
const DEFAULT_MODEL = 'kilo-auto/free'

interface OpenAICompatibleResponse {
	choices?: {message?: {content?: string}}[]
	usage?: {prompt_tokens?: number; completion_tokens?: number}
}

export class KiloProvider implements ProviderAdapter {
	readonly id = 'kilo'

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
			max_tokens: opts.maxTokens ?? 2048,
			temperature: opts.temperature ?? 0.7,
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
			throw new ProviderError('kilo', `HTTP ${res.status}: ${text}`)
		}

		const responseJson: unknown = await res.json()
		const data = responseJson as OpenAICompatibleResponse

		const content = data.choices?.[0]?.message?.content ?? ''

		return {
			content,
			provider: 'kilo',
			model,
			tokensInput: data.usage?.prompt_tokens,
			tokensOutput: data.usage?.completion_tokens,
			latencyMs: Date.now() - start,
		}
	}
}
