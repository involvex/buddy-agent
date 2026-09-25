export interface D1UserFact {
	id: string
	user_id: string
	category: string
	key: string
	value: string
	confidence: number
	source_msg: string | null
	created_at: number
	updated_at: number
}

export interface D1UsageStat {
	id: string
	user_id: string
	provider: string
	model: string
	task_type: string
	tokens_in: number
	tokens_out: number
	date_bucket: string
	request_count: number
}

export type ProviderId = 'opencode' | 'kilo' | 'copilot' | 'gemini' | 'nvidia'

export interface DiscoveredModels {
	provider: ProviderId
	models: string[]
	source: 'live' | 'fallback' | 'mixed'
	fetchedAt: number
}

export interface ModelsResponse {
	providers: DiscoveredModels[]
	fetchedAt: number
}

export interface MemoriesResponse {
	userId: string
	facts: D1UserFact[]
	semantic: {content: string; score: number}[]
}

export interface UsageResponse {
	userId: string
	stats: D1UsageStat[]
}

/** cloud = worker only; local = on-device; hybrid = local for easy, cloud for hard / unloaded */
export type ModelMode = 'cloud' | 'local' | 'hybrid'

export interface FavoriteModel {
	provider: ProviderId | 'local'
	model: string
}

export interface AgentModelDefault {
	provider: ProviderId | 'local'
	model: string
	modelMode: ModelMode
}

export interface AgentProfile {
	id: string
	label: string
	/** Remembered model selection when switching to this agent */
	defaultModel?: AgentModelDefault
}

export interface AppSettings {
	workerUrl: string
	cliSecret: string
	userId: string
	selectedProvider: ProviderId | 'local'
	selectedModel: string
	modelMode: ModelMode
	ggufUrl: string
	/** App-private file:// URI of imported/downloaded GGUF */
	localModelUri: string
	/** Display name of the local GGUF */
	localModelName: string
	/** Pinned cloud/local models shown at top of Models */
	favoriteModels: FavoriteModel[]
	/** Last used models (max 5), newest first */
	recentModels: FavoriteModel[]
	/**
	 * When true, local system prompt avoids refusal-style safety lectures
	 * (uncensored GGUFs still need an Instruct/chat base model — not mmproj).
	 */
	localUncensored: boolean
	/** Optional Hugging Face access token (gated / private GGUF downloads). */
	hfToken: string
}

export const DEFAULT_SETTINGS: AppSettings = {
	workerUrl: 'https://buddy-agent.involvex.workers.dev',
	cliSecret: '',
	userId: 'default',
	selectedProvider: 'gemini',
	selectedModel: '',
	modelMode: 'cloud',
	ggufUrl:
		'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
	localModelUri: '',
	localModelName: '',
	favoriteModels: [],
	recentModels: [],
	localUncensored: false,
	hfToken: '',
}

export function favoriteKey(fav: FavoriteModel): string {
	return `${fav.provider}::${fav.model}`
}

export function isFavorite(
	list: FavoriteModel[],
	provider: ProviderId | 'local',
	model: string,
): boolean {
	return list.some(f => f.provider === provider && f.model === model)
}

/** Push a model to the front of recent list (dedupe, keep 5). */
export function pushRecentModel(
	list: FavoriteModel[],
	entry: FavoriteModel,
): FavoriteModel[] {
	if (!entry.model.trim()) return list
	const key = favoriteKey(entry)
	return [entry, ...list.filter(f => favoriteKey(f) !== key)].slice(0, 5)
}

/**
 * Heuristic: escalate hybrid prompts to cloud when they look hard,
 * need tools/search, or are long.
 */
export function shouldEscalateToCloud(text: string): boolean {
	const t = text.trim()
	if (t.length > 280) return true
	if (t.startsWith('/')) return true
	if (/```/.test(t)) return true
	if (/\b(search|news|weather|browse|http|https|url)\b/i.test(t)) return true
	if (/\b(debug|refactor|implement|architecture|deploy)\b/i.test(t)) return true
	if ((t.match(/\?/g) ?? []).length >= 3) return true
	return false
}
