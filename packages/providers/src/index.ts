import type {
	ProviderConfig,
	ProviderId,
	ProviderResponse,
	TaskType,
} from '@buddy/shared'
import {ProviderError, logger} from '@buddy/shared'
import {CopilotProvider} from './copilot.js'
import {GeminiProvider} from './gemini.js'
import {KiloProvider} from './kilo.js'
import {NvidiaProvider} from './nvidia.js'
import {OpencodeProvider} from './opencode.js'
import type {ProviderAdapter, ProviderCallOptions} from './types.js'

export {
	discoverAllModels,
	discoverProviderModels,
	isModelAllowed,
	type DiscoveredModels,
} from './discover.js'
export {fetchOpenAICompatibleModels, mergeModelLists} from './openai-models.js'
export {
	CopilotProvider,
	GeminiProvider,
	KiloProvider,
	NvidiaProvider,
	OpencodeProvider,
}
export type {ProviderAdapter, ProviderCallOptions}

// ─── Routing matrix ────────────────────────────────────────────────────────

interface RouteEntry {
	provider: ProviderId
	model?: string
}

const DEFAULT_ROUTING: Record<TaskType, RouteEntry[]> = {
	quick: [{provider: 'opencode'}, {provider: 'gemini'}, {provider: 'kilo'}],
	code: [
		{provider: 'kilo'},
		{provider: 'gemini'},
		{provider: 'copilot', model: 'gpt-5.1-mini'},
	],
	'dev-complex': [
		{provider: 'copilot', model: 'gpt-4o'},
		{provider: 'copilot', model: 'github/claude-sonnet-4.6'},
		{provider: 'kilo'},
	],
	analysis: [
		{provider: 'copilot', model: 'github/claude-sonnet-4.6'},
		{provider: 'copilot', model: 'gpt-4o'},
		{provider: 'gemini'},
	],
	writing: [
		{provider: 'copilot', model: 'github/claude-sonnet-4.6'},
		{provider: 'copilot', model: 'gpt-4o'},
		{provider: 'opencode'},
	],
	creative: [
		{provider: 'copilot', model: 'github/claude-sonnet-4.6'},
		{provider: 'gemini'},
		{provider: 'kilo'},
	],
	factual: [{provider: 'gemini'}, {provider: 'opencode'}, {provider: 'kilo'}],
}

function parseRoutingEnvVar(taskType: TaskType): RouteEntry[] | null {
	const envKey = `BUDDY_ROUTING_${taskType.toUpperCase().replace(/-/g, '_')}`
	const value = process.env[envKey]
	if (!value) return null

	const providers = value.split(',').map(p => p.trim().toLowerCase())
	const entries: RouteEntry[] = []

	for (const p of providers) {
		if (p === 'kilo') entries.push({provider: 'kilo'})
		else if (p === 'gemini') entries.push({provider: 'gemini'})
		else if (p === 'opencode') entries.push({provider: 'opencode'})
		else if (p === 'nvidia') entries.push({provider: 'nvidia'})
		else if (p.startsWith('copilot')) {
			const model = p.replace('copilot:', '').trim() || 'gpt-4o'
			entries.push({provider: 'copilot', model})
		}
	}

	return entries.length > 0 ? entries : null
}

function buildRoutingMatrix(): Record<TaskType, RouteEntry[]> {
	const matrix: Record<TaskType, RouteEntry[]> = {} as Record<
		TaskType,
		RouteEntry[]
	>
	const taskTypes: TaskType[] = [
		'quick',
		'code',
		'dev-complex',
		'analysis',
		'writing',
		'creative',
		'factual',
	]

	for (const task of taskTypes) {
		matrix[task] = parseRoutingEnvVar(task) ?? DEFAULT_ROUTING[task]
	}

	const defaultProvider = process.env.BUDDY_DEFAULT_PROVIDER as
		ProviderId | undefined
	if (
		defaultProvider &&
		['kilo', 'gemini', 'copilot', 'opencode', 'nvidia'].includes(
			defaultProvider,
		)
	) {
		for (const task of taskTypes) {
			const existing = matrix[task]
			const idx = existing.findIndex(e => e.provider === defaultProvider)
			if (idx > 0) {
				const [removed] = existing.splice(idx, 1)
				if (removed) matrix[task] = [removed, ...existing]
			}
		}
	}

	return matrix
}

const ROUTING_MATRIX = buildRoutingMatrix()

// ─── Provider registry ─────────────────────────────────────────────────────

function buildRegistry(cfg: ProviderConfig): Map<string, ProviderAdapter> {
	const reg = new Map<string, ProviderAdapter>()
	reg.set('kilo', new KiloProvider(cfg.kiloApiKey))
	reg.set('gemini', new GeminiProvider(cfg.geminiApiKey))
	reg.set('copilot:gpt-4o', new CopilotProvider(cfg.ghToken, 'gpt-4o'))
	reg.set(
		'copilot:gpt-5.1-mini',
		new CopilotProvider(cfg.ghToken, 'gpt-5.1-mini'),
	)
	reg.set(
		'copilot:github/claude-sonnet-4.6',
		new CopilotProvider(cfg.ghToken, 'github/claude-sonnet-4.6'),
	)
	reg.set(
		'opencode',
		new OpencodeProvider(cfg.opencodeApiKey, cfg.opencodeBaseUrl),
	)
	reg.set('nvidia', new NvidiaProvider(cfg.nvidiaApiKey))
	return reg
}

function registryKey(entry: RouteEntry): string {
	if (entry.provider === 'copilot' && entry.model) {
		return `copilot:${entry.model}`
	}
	return entry.provider
}

// ─── Main exported function ────────────────────────────────────────────────

export async function callProvider(
	taskType: TaskType,
	opts: ProviderCallOptions,
	cfg: ProviderConfig,
	providerOverride?: ProviderId,
	modelOverrides?: Partial<Record<ProviderId, string>>,
): Promise<ProviderResponse> {
	const registry = buildRegistry(cfg)

	// Build fallback chain from routing matrix; override just moves primary to front.
	let chain = [...ROUTING_MATRIX[taskType]]
	if (providerOverride) {
		const idx = chain.findIndex(e => e.provider === providerOverride)
		if (idx > 0) {
			const [removed] = chain.splice(idx, 1)
			if (removed !== undefined) chain = [removed, ...chain]
		}
	}

	let lastErr: unknown
	for (const entry of chain) {
		const key = registryKey(entry)
		const adapter = registry.get(key)
		if (!adapter) continue

		const modelOverride = modelOverrides?.[entry.provider]

		try {
			logger.info('Calling provider', {key, taskType, model: modelOverride})
			return await adapter.call({...opts, model: modelOverride})
		} catch (err) {
			logger.warn('Provider failed, trying next fallback', {
				key,
				error: String(err),
			})
			lastErr = err
		}
	}

	throw new ProviderError(
		'all',
		`All providers failed for task '${taskType}': ${String(lastErr)}`,
	)
}
