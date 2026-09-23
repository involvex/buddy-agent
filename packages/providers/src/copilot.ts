import type {ChatMessage, CopilotModel, ProviderResponse} from '@buddy/shared'
import {ProviderError} from '@buddy/shared'
import {fetchOpenAICompatibleModels} from './openai-models.js'
import type {ProviderAdapter, ProviderCallOptions} from './types.js'

const BASE_URL = 'https://api.githubcopilot.com'

interface OpenAICompatibleResponse {
	choices?: {message?: {content?: string}}[]
	usage?: {prompt_tokens?: number; completion_tokens?: number}
}

export class CopilotProvider implements ProviderAdapter {
	readonly id = 'copilot'

	constructor(
		private readonly ghToken: string,
		private readonly model: CopilotModel = 'gpt-4o',
	) {}

	async listModels(): Promise<string[]> {
		return fetchOpenAICompatibleModels(BASE_URL, this.ghToken, {
			'editor-version': 'vscode/1.85.0',
			'editor-plugin-version': 'copilot-chat/0.12.0',
			'Copilot-Integration-Id': 'vscode-chat',
		})
	}

	async call(opts: ProviderCallOptions): Promise<ProviderResponse> {
		const start = Date.now()
		const model = (opts.model ?? this.model) as CopilotModel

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
				Authorization: `Bearer ${this.ghToken}`,
				'editor-version': 'vscode/1.85.0',
				'editor-plugin-version': 'copilot-chat/0.12.0',
				'Copilot-Integration-Id': 'vscode-chat',
			},
			body: JSON.stringify(body),
		})

		if (!res.ok) {
			const text = await res.text().catch(() => res.statusText)
			throw new ProviderError('copilot', `HTTP ${res.status}: ${text}`)
		}

		const responseJson: unknown = await res.json()
		const data = responseJson as OpenAICompatibleResponse

		const content = data.choices?.[0]?.message?.content ?? ''

		return {
			content,
			provider: 'copilot',
			model,
			tokensInput: data.usage?.prompt_tokens,
			tokensOutput: data.usage?.completion_tokens,
			latencyMs: Date.now() - start,
		}
	}
}
