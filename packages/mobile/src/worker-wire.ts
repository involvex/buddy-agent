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
		const timer = setTimeout(() => controller.abort(), 4000)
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
	apiOk: boolean
	detail: string
}

export interface ConnectionTestResult {
	ok: boolean
	healthOk: boolean
	apiOk: boolean
	workerUrl: string
	secretSet: boolean
	message: string
	status?: number
}

/**
 * Probe /health and optionally /api/models (needs CLI_SECRET).
 */
export async function testWorkerConnection(
	workerUrl: string,
	cliSecret: string,
): Promise<ConnectionTestResult> {
	const base = workerUrl.replace(/\/$/, '')
	const secretSet = cliSecret.trim().length > 0

	if (!base) {
		return {
			ok: false,
			healthOk: false,
			apiOk: false,
			workerUrl: '',
			secretSet,
			message: 'Worker URL is empty',
		}
	}

	let healthOk = false
	try {
		const controller = new AbortController()
		const timer = setTimeout(() => controller.abort(), 5000)
		const res = await fetch(`${base}/health`, {signal: controller.signal})
		clearTimeout(timer)
		healthOk = res.ok
		if (!res.ok) {
			return {
				ok: false,
				healthOk: false,
				apiOk: false,
				workerUrl: base,
				secretSet,
				status: res.status,
				message: `Health check failed (HTTP ${res.status})`,
			}
		}
	} catch (err) {
		const reason =
			err instanceof Error && err.name === 'AbortError'
				? 'timeout'
				: String(err)
		return {
			ok: false,
			healthOk: false,
			apiOk: false,
			workerUrl: base,
			secretSet,
			message: `Cannot reach worker (${reason}). Check URL / network.`,
		}
	}

	if (!secretSet) {
		return {
			ok: false,
			healthOk: true,
			apiOk: false,
			workerUrl: base,
			secretSet: false,
			message:
				'Worker is up, but CLI_SECRET is missing. Paste it in Settings (must match wrangler secret).',
		}
	}

	try {
		const controller = new AbortController()
		const timer = setTimeout(() => controller.abort(), 12000)
		const res = await fetch(`${base}/api/models`, {
			signal: controller.signal,
			headers: {
				'Content-Type': 'application/json',
				'x-cli-secret': cliSecret.trim(),
			},
		})
		clearTimeout(timer)
		const text = await res.text().catch(() => '')
		if (!res.ok) {
			let errMsg = `HTTP ${res.status}`
			try {
				const body = JSON.parse(text) as {error?: string}
				if (body.error) errMsg = body.error
			} catch {
				/* ignore */
			}
			const hint =
				res.status === 401
					? ' Secret does not match worker CLI_SECRET.'
					: res.status === 503
						? ' Worker has no CLI_SECRET configured.'
						: ''
			return {
				ok: false,
				healthOk: true,
				apiOk: false,
				workerUrl: base,
				secretSet: true,
				status: res.status,
				message: `API failed: ${errMsg}.${hint}`,
			}
		}
		return {
			ok: true,
			healthOk: true,
			apiOk: true,
			workerUrl: base,
			secretSet: true,
			status: res.status,
			message: 'Connected — health + /api/models OK',
		}
	} catch (err) {
		return {
			ok: false,
			healthOk: true,
			apiOk: false,
			workerUrl: base,
			secretSet: true,
			message: `API request failed: ${String(err)}`,
		}
	}
}

/**
 * Fill empty worker URL / CLI secret from Expo extra (repo `.env` at prebuild)
 * and pick the first `/health`-ok URL. Then verify API when secret is present.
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

	let picked: string | null = null
	for (const url of candidates) {
		const ok = await probeHealth(url)
		if (ok) {
			picked = url
			break
		}
	}

	if (picked) {
		next.workerUrl = picked
	} else if (!next.workerUrl.trim()) {
		next.workerUrl = extra.buddyAgentUrl ?? DEFAULT_SETTINGS.workerUrl
	}

	const test = await testWorkerConnection(next.workerUrl, next.cliSecret)
	const source: WireResult['source'] =
		picked && picked === current.workerUrl
			? 'existing'
			: picked
				? 'probe'
				: extra.buddyAgentUrl
					? 'extra'
					: 'default'

	return {
		settings: next,
		wire: {
			workerUrl: next.workerUrl,
			cliSecret: next.cliSecret,
			source,
			healthy: test.healthOk,
			apiOk: test.apiOk,
			detail: test.message,
		},
	}
}
