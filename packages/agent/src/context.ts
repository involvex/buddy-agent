import type {SearchResult} from '@buddy/memory'
import type {ChatMessage, IncomingMessage} from '@buddy/shared'
import type {ProductHuntPost} from './tools/productHunt.js'
import type {WebSearchResult} from './tools/webSearch.js'

export interface ContextWindow {
	systemPrompt: string
	messages: ChatMessage[]
}

export interface ContextExtras {
	/** Pre-formatted time string injected as [Current Time] section. */
	currentTime?: string
	/** Web search results injected as [Web Search Results] section. */
	searchResults?: WebSearchResult[]
	/** Product Hunt posts injected as [Product Hunt Results] section. */
	productHuntResults?: ProductHuntPost[]
}

const BASE_SYSTEM = `You are Buddy, a highly capable personal AI assistant.
You are friendly, direct, and efficient.
You remember details shared in previous conversations and use them proactively.
Never claim you cannot remember — check the [Memory] facts provided.
Keep responses concise unless depth is explicitly requested.`

/**
 * Build the context window sent to the AI provider.
 * Injects relevant facts from SuperMemory, the session message history,
 * the current time, and any pre-fetched web search results.
 */
export function buildContext(
	incoming: IncomingMessage,
	history: ChatMessage[],
	facts: SearchResult[],
	displayName?: string,
	extras?: ContextExtras,
): ContextWindow {
	const userSection = displayName ? `\nUser name: ${displayName}` : ''

	const memSection =
		facts.length > 0
			? '\n\n[Memory — relevant facts about the user]\n' +
				facts.map(f => `• ${f.content}`).join('\n')
			: ''

	const timeSection = extras?.currentTime
		? `\n\n[Current Time]\n${extras.currentTime}`
		: ''

	const searchSection =
		extras?.searchResults && extras.searchResults.length > 0
			? '\n\n[Web Search Results]\n' +
				extras.searchResults
					.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`)
					.join('\n')
			: ''

	const phSection =
		extras?.productHuntResults && extras.productHuntResults.length > 0
			? "\n\n[Product Hunt Results — today's top launches]\n" +
				extras.productHuntResults
					.map(
						(p, i) =>
							`${i + 1}. ${p.name} (▲${p.votesCount})\n   ${p.tagline}\n   ${p.url}` +
							(p.topics.length ? `\n   Topics: ${p.topics.join(', ')}` : ''),
					)
					.join('\n')
			: ''

	const systemPrompt = `${BASE_SYSTEM}${userSection}${memSection}${timeSection}${searchSection}${phSection}`

	// Keep up to last 20 messages from session history.
	const trimmedHistory = history.slice(-20)

	const messages: ChatMessage[] = [
		...trimmedHistory,
		{role: 'user', content: incoming.text},
	]

	return {systemPrompt, messages}
}
