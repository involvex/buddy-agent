import Constants from 'expo-constants'
import {Platform} from 'react-native'

import type {AppSettings} from './types'
import {DEFAULT_SETTINGS} from './types'

export interface BuddyExtra {
	buddyAgentUrl?: string
	cliSecret?: string
}

export function readBuddyExtra(): BuddyExtra {
	const extra = Constants.expoConfig?.extra as BuddyExtra | undefined
	return {
		buddyAgentUrl: extra?.buddyAgentUrl?.replace(/\/$/, '') || undefined,
		cliSecret: extra?.cliSecret || undefined,
	}
}

async function probeHealth(baseUrl: string): Promise<boolean> {
	try {
		const controller = new AbortController()
		const timer = setTimeout(() => controller.abort(), 2500)
		const res = await fetch(`${baseUrl.replace(/\/$/, '')}/health`, {
			signal: controller.signal,
		})
		clearTimeout(timer)
		return res.ok
	} catch {
		return false
	}
}

/** Candidate worker URLs: baked config, production, then local/emulator. */
export function workerCandidates(preferred?: string): string[] {
	const list = [
		preferred,
		readBuddyExtra().buddyAgentUrl,
		DEFAULT_SETTINGS.workerUrl,
		Platform.OS === 'android' ? 'http://10.0.2.2:8787' : undefined,
		'http://127.0.0.1:8787',
		'http://localhost:8787',
	]
	const seen = new Set<string>()
	const out: string[] = []
	for (const raw of list) {
		if (!raw) continue
		const url = raw.replace(/\/$/, '')
		if (seen.has(url)) continue
		seen.add(url)
		out.push(url)
	}
	return out
}

export interface WireResult {
	workerUrl: string
	cliSecret: string
	source: 'probe' | 'extra' | 'existing' | 'default'
	healthy: boolean
}

/**
 * Fill empty worker URL / CLI secret from Expo extra (repo `.env` at prebuild)
 * and pick the first `/health`-ok URL.
 */
export async function autoWireSettings(
	current: AppSettings,
): Promise<{settings: AppSettings; wire: WireResult}> {
	const extra = readBuddyExtra()
	const next: AppSettings = {...current}

	if (!next.cliSecret.trim() && extra.cliSecret) {
		next.cliSecret = extra.cliSecret
	}

	const preferred = next.workerUrl.trim() || extra.buddyAgentUrl
	const candidates = workerCandidates(preferred)

	for (const url of candidates) {
		const ok = await probeHealth(url)
		if (ok) {
			next.workerUrl = url
			return {
				settings: next,
				wire: {
					workerUrl: url,
					cliSecret: next.cliSecret,
					source: url === current.workerUrl ? 'existing' : 'probe',
					healthy: true,
				},
			}
		}
	}

	if (!next.workerUrl.trim()) {
		next.workerUrl = extra.buddyAgentUrl ?? DEFAULT_SETTINGS.workerUrl
	}

	return {
		settings: next,
		wire: {
			workerUrl: next.workerUrl,
			cliSecret: next.cliSecret,
			source: extra.buddyAgentUrl ? 'extra' : 'default',
			healthy: false,
		},
	}
}
