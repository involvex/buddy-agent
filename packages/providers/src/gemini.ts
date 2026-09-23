import type {ProviderResponse} from '@buddy/shared'
import {ProviderError} from '@buddy/shared'
import {GoogleGenAI} from '@google/genai'
import type {ProviderAdapter, ProviderCallOptions} from './types.js'

const DEFAULT_MODEL = 'gemini-3-flash-preview'

export class GeminiProvider implements ProviderAdapter {
	readonly id = 'gemini'
	private readonly ai: GoogleGenAI

	constructor(apiKey: string) {
		this.ai = new GoogleGenAI({apiKey})
	}

	async listModels(): Promise<string[]> {
		try {
			const pager = await this.ai.models.list({config: {pageSize: 100}})
			const ids: string[] = []
			for await (const m of pager) {
				const name = m.name?.replace(/^models\//, '')
				if (name) ids.push(name)
			}
			return [...new Set(ids)].sort((a, b) => a.localeCompare(b))
		} catch {
			return []
		}
	}

	async call(opts: ProviderCallOptions): Promise<ProviderResponse> {
		const start = Date.now()
		const model = opts.model ?? DEFAULT_MODEL

		// Convert ChatMessage[] → Gemini content format (role "model" instead of "assistant").
		// System messages are handled via systemInstruction, not as content turns.
		const contents = opts.messages
			.filter(m => m.role !== 'system')
			.map(m => ({
				role: m.role === 'assistant' ? 'model' : 'user',
				parts: [{text: m.content}],
			}))

		// Build the per-request config.
		const config: Record<string, unknown> = {
			maxOutputTokens: opts.maxTokens ?? 2048,
			temperature: opts.temperature ?? 0.7,
		}

		if (opts.systemPrompt) {
			config.systemInstruction = opts.systemPrompt
		}

		// Enable Gemini's native Google Search grounding when requested.
		// No extra API key needed — the Gemini API handles it internally.
		if (opts.enableSearch) {
			config.tools = [{googleSearch: {}}]
		}

		try {
			let text = ''
			let inputTokens = 0
			let outputTokens = 0

			// Collect streaming chunks for a complete response.
			const stream = await this.ai.models.generateContentStream({
				model,
				config,
				contents,
			})

			for await (const chunk of stream) {
				if (chunk.text) text += chunk.text
				if (chunk.usageMetadata) {
					inputTokens = chunk.usageMetadata.promptTokenCount ?? 0
					outputTokens = chunk.usageMetadata.candidatesTokenCount ?? 0
				}
			}

			return {
				content: text,
				provider: 'gemini',
				model,
				tokensInput: inputTokens || undefined,
				tokensOutput: outputTokens || undefined,
				latencyMs: Date.now() - start,
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err)
			throw new ProviderError('gemini', msg)
		}
	}
}
