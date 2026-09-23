import type {ProviderConfig, ProviderId} from '@buddy/shared'
import {PROVIDER_MODELS, logger} from '@buddy/shared'
import {CopilotProvider} from './copilot.js'
import {GeminiProvider} from './gemini.js'
import {KiloProvider} from './kilo.js'
import {NvidiaProvider} from './nvidia.js'
import {mergeModelLists} from './openai-models.js'
import {OpencodeProvider} from './opencode.js'
import type {ProviderAdapter} from './types.js'

export interface DiscoveredModels {
	provider: ProviderId
	models: string[]
	source: 'live' | 'fallback' | 'mixed'
	fetchedAt: number
}

/** Minimal KV surface used for model-list caching (Cloudflare KVNamespace). */
export interface ModelListCache {
	get(key: string, type: 'json'): Promise<unknown>
	put(
		key: string,
		value: string,
		options?: {expirationTtl?: number},
	): Promise<void>
}

const MODEL_CACHE_TTL_SEC = 3600
const ALL_PROVIDERS: ProviderId[] = [
	'opencode',
	'kilo',
	'copilot',
	'gemini',
	'nvidia',
]

function adapterFor(
	provider: ProviderId,
	cfg: ProviderConfig,
): ProviderAdapter {
	switch (provider) {
		case 'kilo':
			return new KiloProvider(cfg.kiloApiKey)
		case 'gemini':
			return new GeminiProvider(cfg.geminiApiKey)
		case 'copilot':
			return new CopilotProvider(cfg.ghToken)
		case 'opencode':
			return new OpencodeProvider(cfg.opencodeApiKey, cfg.opencodeBaseUrl)
		case 'nvidia':
			return new NvidiaProvider(cfg.nvidiaApiKey)
	}
}

function cacheKey(provider: ProviderId): string {
	return `models:v1:${provider}`
}

export async function discoverProviderModels(
	provider: ProviderId,
	cfg: ProviderConfig,
	kv?: ModelListCache,
): Promise<DiscoveredModels> {
	const fetchedAt = Date.now()
	const fallback = [...PROVIDER_MODELS[provider]]

	if (kv) {
		const cached = await kv.get(cacheKey(provider), 'json')
		if (cached && typeof cached === 'object') {
			const entry = cached as DiscoveredModels
			if (Array.isArray(entry.models) && entry.models.length > 0) {
				return entry
			}
		}
	}

	const adapter = adapterFor(provider, cfg)
	let live: string[] = []
	try {
		live = (await adapter.listModels?.()) ?? []
	} catch (err) {
		logger.warn('listModels failed', {provider, error: String(err)})
	}

	const models = mergeModelLists(live, fallback)
	const source: DiscoveredModels['source'] =
		live.length === 0
			? 'fallback'
			: fallback.every(m => live.includes(m))
				? 'live'
				: 'mixed'

	const result: DiscoveredModels = {provider, models, source, fetchedAt}

	if (kv) {
		await kv.put(cacheKey(provider), JSON.stringify(result), {
			expirationTtl: MODEL_CACHE_TTL_SEC,
		})
	}

	return result
}

export async function discoverAllModels(
	cfg: ProviderConfig,
	kv?: ModelListCache,
	providers: readonly ProviderId[] = ALL_PROVIDERS,
): Promise<DiscoveredModels[]> {
	return Promise.all(providers.map(p => discoverProviderModels(p, cfg, kv)))
}

export function isModelAllowed(
	provider: ProviderId,
	model: string,
	discovered?: readonly string[],
): boolean {
	if (discovered?.includes(model)) return true
	return PROVIDER_MODELS[provider].includes(model)
}
