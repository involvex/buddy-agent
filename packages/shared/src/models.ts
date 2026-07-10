import {NVIDIA_FREE_CHAT_MODELS} from './nvidia-models.js'
import type {ProviderId} from './types.js'

/** Curated model allowlist per provider (user-selectable via /model). */
export const PROVIDER_MODELS: Record<ProviderId, readonly string[]> = {
	opencode: [
		'minimax-2.5-free',
		'deepseek-v4-flash-free',
		'mimo-v2.5-free',
		'hy3-free',
		'nemotron-3-ultra-free',
		'north-mini-code-free',
	],
	kilo: ['kilo-auto/free', 'minimax-m2.7'],
	copilot: ['gpt-4o', 'gpt-5.1-mini', 'github/claude-sonnet-4.6'],
	gemini: ['gemini-3-flash-preview'],
	nvidia: [...NVIDIA_FREE_CHAT_MODELS],
}

export function isValidModelForProvider(
	provider: ProviderId,
	model: string,
): boolean {
	return PROVIDER_MODELS[provider].includes(model)
}

export function getDefaultModel(provider: ProviderId): string {
	return PROVIDER_MODELS[provider][0] ?? ''
}
