import {logger} from '@buddy/shared'

interface OpenAIModelsResponse {
	data?: {id?: string}[]
}

/** Fetch model IDs from an OpenAI-compatible `/models` endpoint. */
export async function fetchOpenAICompatibleModels(
	baseUrl: string,
	apiKey: string,
	headers: Record<string, string> = {},
): Promise<string[]> {
	const url = `${baseUrl.replace(/\/$/, '')}/models`
	try {
		const res = await fetch(url, {
			method: 'GET',
			headers: {
				Authorization: `Bearer ${apiKey}`,
				...headers,
			},
		})
		if (!res.ok) {
			const err = await res.text().catch(() => res.statusText)
			logger.warn('Model list fetch failed', {url, status: res.status, err})
			return []
		}
		const json: unknown = await res.json()
		const data = json as OpenAIModelsResponse
		const ids = (data.data ?? [])
			.map(m => m.id)
			.filter((id): id is string => typeof id === 'string' && id.length > 0)
		return [...new Set(ids)].sort((a, b) => a.localeCompare(b))
	} catch (err) {
		logger.warn('Model list fetch error', {url, error: String(err)})
		return []
	}
}

/** Merge live model IDs with curated fallbacks; live IDs first, then missing curated. */
export function mergeModelLists(
	live: readonly string[],
	fallback: readonly string[],
): string[] {
	const seen = new Set<string>()
	const out: string[] = []
	for (const id of live) {
		if (!seen.has(id)) {
			seen.add(id)
			out.push(id)
		}
	}
	for (const id of fallback) {
		if (!seen.has(id)) {
			seen.add(id)
			out.push(id)
		}
	}
	return out
}
