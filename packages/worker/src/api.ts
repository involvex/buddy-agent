import type {Env} from '@buddy/agent'
import {
	SupermemoryClient,
	deletePushToken,
	deleteUserFact,
	getUsageStats,
	getUserFacts,
	listPushTokens,
	upsertPushToken,
	upsertUserFact,
} from '@buddy/memory'
import {
	discoverAllModels,
	discoverProviderModels,
	type DiscoveredModels,
} from '@buddy/providers'
import type {ProviderConfig, ProviderId} from '@buddy/shared'
import {logger} from '@buddy/shared'

const PROVIDER_IDS: ProviderId[] = [
	'opencode',
	'kilo',
	'copilot',
	'gemini',
	'nvidia',
]

export function buildProviderConfig(env: Env): ProviderConfig {
	return {
		kiloApiKey: env.KILO_API_KEY,
		geminiApiKey: env.GEMiNI_API_KEY,
		ghToken: env.GH_TOKEN,
		opencodeApiKey: env.OPENCODE_API_KEY,
		opencodeBaseUrl: env.OPENCODE_BASE_URL,
		nvidiaApiKey: env.NVIDIA_API_KEY,
		searchApiKey: env.TAVILY_API_KEY,
		exaApiKey: env.EXA_API_KEY,
	}
}

export function authorizeApiSecret(
	request: Request,
	env: Env,
): Response | null {
	if (!env.CLI_SECRET) {
		return new Response(JSON.stringify({error: 'CLI_SECRET not configured'}), {
			status: 503,
			headers: {'Content-Type': 'application/json'},
		})
	}
	const secret =
		request.headers.get('x-cli-secret') ??
		new URL(request.url).searchParams.get('secret')
	if (!secret || secret !== env.CLI_SECRET) {
		return new Response(JSON.stringify({error: 'Unauthorized'}), {
			status: 401,
			headers: {'Content-Type': 'application/json'},
		})
	}
	return null
}

function json(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: {
			'Content-Type': 'application/json',
			'Access-Control-Allow-Origin': '*',
			'Access-Control-Allow-Headers': 'Content-Type, x-cli-secret',
			'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
		},
	})
}

function isProviderId(value: string): value is ProviderId {
	return (PROVIDER_IDS as string[]).includes(value)
}

function resolveUserId(url: URL): string {
	return url.searchParams.get('userId') ?? 'cli:default'
}

/** Handle /api/* routes. Returns null if path is not an API route. */
export async function handleApiRoutes(
	request: Request,
	env: Env,
): Promise<Response | null> {
	const url = new URL(request.url)
	if (!url.pathname.startsWith('/api/')) return null

	if (request.method === 'OPTIONS') {
		return json({})
	}

	const auth = authorizeApiSecret(request, env)
	if (auth) return auth

	const cfg = buildProviderConfig(env)
	const kv = env.BUDDY_PROVIDER_STATUS

	// GET /api/models
	if (url.pathname === '/api/models' && request.method === 'GET') {
		try {
			const results = await discoverAllModels(cfg, kv)
			return json({
				providers: results,
				fetchedAt: Date.now(),
			})
		} catch (err) {
			logger.error('GET /api/models failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	// GET /api/models/:provider
	const modelsMatch = /^\/api\/models\/([a-z]+)$/.exec(url.pathname)
	if (modelsMatch && request.method === 'GET') {
		const provider = modelsMatch[1] ?? ''
		if (!isProviderId(provider)) {
			return json({error: `Unknown provider: ${provider}`}, 400)
		}
		try {
			const result: DiscoveredModels = await discoverProviderModels(
				provider,
				cfg,
				kv,
			)
			return json(result)
		} catch (err) {
			logger.error('GET /api/models/:provider failed', {
				provider,
				error: String(err),
			})
			return json({error: String(err)}, 500)
		}
	}

	// GET /api/memories?userId=&q=
	if (url.pathname === '/api/memories' && request.method === 'GET') {
		const userId = resolveUserId(url)
		const q = url.searchParams.get('q')?.trim()
		try {
			const facts = await getUserFacts(env.BUDDY_DB, userId)
			let semantic: {content: string; score: number}[] = []
			if (q && env.SUPERMEMORY_API_KEY) {
				const sm = new SupermemoryClient(env.SUPERMEMORY_API_KEY)
				semantic = await sm.search(userId, q, 20)
			}
			const filtered = q
				? facts.filter(
						f =>
							f.key.toLowerCase().includes(q.toLowerCase()) ||
							f.value.toLowerCase().includes(q.toLowerCase()) ||
							f.category.toLowerCase().includes(q.toLowerCase()),
					)
				: facts
			return json({userId, facts: filtered, semantic})
		} catch (err) {
			logger.error('GET /api/memories failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	// POST /api/memories — {userId, category, key, value}
	if (url.pathname === '/api/memories' && request.method === 'POST') {
		try {
			const raw: unknown = await request.json()
			const body = raw as {
				userId?: string
				category?: string
				key?: string
				value?: string
			}
			const userId = body.userId ?? 'cli:default'
			const category = body.category?.trim() || 'general'
			const key = body.key?.trim()
			const value = body.value?.trim()
			if (!key || !value) {
				return json({error: 'key and value required'}, 400)
			}
			await upsertUserFact(env.BUDDY_DB, userId, category, key, value)
			if (env.SUPERMEMORY_API_KEY) {
				const sm = new SupermemoryClient(env.SUPERMEMORY_API_KEY)
				await sm.store(userId, `${key}: ${value}`, {category, key})
			}
			return json({ok: true, userId, category, key, value})
		} catch (err) {
			logger.error('POST /api/memories failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	// PATCH /api/memories/:id — {value, category?}
	const patchMatch = /^\/api\/memories\/([^/]+)$/.exec(url.pathname)
	if (patchMatch && request.method === 'PATCH') {
		const id = decodeURIComponent(patchMatch[1] ?? '')
		try {
			const raw: unknown = await request.json()
			const body = raw as {
				userId?: string
				value?: string
				category?: string
				key?: string
			}
			const userId = body.userId ?? 'cli:default'
			const facts = await getUserFacts(env.BUDDY_DB, userId)
			const existing = facts.find(f => f.id === id)
			if (!existing) return json({error: 'Not found'}, 404)
			const value = body.value?.trim() ?? existing.value
			const category = body.category?.trim() ?? existing.category
			const key = body.key?.trim() ?? existing.key
			await upsertUserFact(env.BUDDY_DB, userId, category, key, value)
			return json({ok: true, id, userId, category, key, value})
		} catch (err) {
			logger.error('PATCH /api/memories failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	// DELETE /api/memories/:id?userId=
	if (patchMatch && request.method === 'DELETE') {
		const id = decodeURIComponent(patchMatch[1] ?? '')
		const userId = resolveUserId(url)
		try {
			const deleted = await deleteUserFact(env.BUDDY_DB, userId, id)
			if (!deleted) return json({error: 'Not found'}, 404)
			return json({ok: true, id})
		} catch (err) {
			logger.error('DELETE /api/memories failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	// GET /api/usage?userId=
	if (url.pathname === '/api/usage' && request.method === 'GET') {
		const userId = resolveUserId(url)
		try {
			const stats = await getUsageStats(env.BUDDY_DB, userId)
			return json({userId, stats})
		} catch (err) {
			logger.error('GET /api/usage failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	// PUT /api/push-token — {userId, token, platform?}
	if (url.pathname === '/api/push-token' && request.method === 'PUT') {
		try {
			const raw: unknown = await request.json()
			const body = raw as {userId?: string; token?: string; platform?: string}
			const rawId = body.userId?.trim() || 'default'
			// Mobile registers as cli:{id}; keep platform prefixes (telegram:, discord:) intact.
			const userId = rawId.includes(':') ? rawId : `cli:${rawId}`
			const token = body.token?.trim()
			if (!token) return json({error: 'token required'}, 400)
			await upsertPushToken(
				env.BUDDY_DB,
				userId,
				token,
				body.platform?.trim() || 'expo',
			)
			return json({ok: true, userId})
		} catch (err) {
			logger.error('PUT /api/push-token failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	// DELETE /api/push-token?userId=
	if (url.pathname === '/api/push-token' && request.method === 'DELETE') {
		const rawId = resolveUserId(url).trim() || 'default'
		const userId = rawId.includes(':') ? rawId : `cli:${rawId}`
		try {
			const deleted = await deletePushToken(env.BUDDY_DB, userId)
			return json({ok: true, deleted, userId})
		} catch (err) {
			logger.error('DELETE /api/push-token failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	// GET /api/push-tokens — count only (auth via CLI secret; no token leakage)
	if (url.pathname === '/api/push-tokens' && request.method === 'GET') {
		try {
			const tokens = await listPushTokens(env.BUDDY_DB)
			return json({
				count: tokens.length,
				cliCount: tokens.filter(t => t.user_id.startsWith('cli:')).length,
			})
		} catch (err) {
			logger.error('GET /api/push-tokens failed', {error: String(err)})
			return json({error: String(err)}, 500)
		}
	}

	return json({error: 'Not Found'}, 404)
}
