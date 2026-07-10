/**
 * KV cache layer — fast session window + rate limiting + user/provider caching.
 *
 * Keys:
 *   BUDDY_SESSIONS    session:{convId}          → ChatMessage[]  (30 min TTL)
 *   BUDDY_RATE_LIMITS rl:{userId}:{minuteBucket} → number         (2 min TTL)
 *   BUDDY_USER_CACHE  user:{userId}             → D1User          (1 hr TTL)
 *   BUDDY_PROVIDER_STATUS  provider:{name}      → "ok"|"down"    (5 min TTL)
 */

export interface ChatMessage {
	role: 'user' | 'assistant' | 'system'
	content: string
}

// ─── Session window ───────────────────────────────────────────────────────────

const SESSION_TTL = 60 * 30 // 30 minutes

export async function getSession(
	kv: KVNamespace,
	convId: string,
): Promise<ChatMessage[]> {
	const raw = await kv.get(`session:${convId}`)
	if (!raw) return []
	try {
		return JSON.parse(raw) as ChatMessage[]
	} catch {
		return []
	}
}

export async function setSession(
	kv: KVNamespace,
	convId: string,
	messages: ChatMessage[],
	ttl = SESSION_TTL,
): Promise<void> {
	// Keep only last 30 messages to cap KV value size.
	const trimmed = messages.slice(-30)
	await kv.put(`session:${convId}`, JSON.stringify(trimmed), {
		expirationTtl: ttl,
	})
}

export async function appendToSession(
	kv: KVNamespace,
	convId: string,
	message: ChatMessage,
	ttl = SESSION_TTL,
): Promise<void> {
	const existing = await getSession(kv, convId)
	existing.push(message)
	await setSession(kv, convId, existing, ttl)
}

export async function clearSession(
	kv: KVNamespace,
	convId: string,
): Promise<void> {
	await kv.delete(`session:${convId}`)
}

// ─── Rate limiting ────────────────────────────────────────────────────────────

const RATE_LIMIT_TTL = 120 // 2 minutes (covers current + previous minute)

export async function getRateCount(
	kv: KVNamespace,
	userId: string,
): Promise<number> {
	const bucket = Math.floor(Date.now() / 60_000)
	const raw = await kv.get(`rl:${userId}:${bucket}`)
	return parseInt(raw ?? '0', 10)
}

export async function incrementRateCount(
	kv: KVNamespace,
	userId: string,
): Promise<number> {
	const bucket = Math.floor(Date.now() / 60_000)
	const key = `rl:${userId}:${bucket}`
	const raw = await kv.get(key)
	const next = parseInt(raw ?? '0', 10) + 1
	await kv.put(key, String(next), {expirationTtl: RATE_LIMIT_TTL})
	return next
}

// ─── User profile cache ───────────────────────────────────────────────────────

const USER_CACHE_TTL = 60 * 60 // 1 hour

export async function getCachedUser<T>(
	kv: KVNamespace,
	userId: string,
): Promise<T | null> {
	const raw = await kv.get(`user:${userId}`)
	if (!raw) return null
	try {
		return JSON.parse(raw) as T
	} catch {
		return null
	}
}

export async function setCachedUser<T>(
	kv: KVNamespace,
	userId: string,
	user: T,
	ttl = USER_CACHE_TTL,
): Promise<void> {
	await kv.put(`user:${userId}`, JSON.stringify(user), {expirationTtl: ttl})
}

export async function invalidateUserCache(
	kv: KVNamespace,
	userId: string,
): Promise<void> {
	await kv.delete(`user:${userId}`)
}

// ─── Provider status ──────────────────────────────────────────────────────────

const PROVIDER_STATUS_TTL = 60 * 5 // 5 minutes

export type ProviderStatus = 'ok' | 'down' | 'degraded'

export async function getProviderStatus(
	kv: KVNamespace,
	providerName: string,
): Promise<ProviderStatus> {
	const raw = await kv.get(`provider:${providerName}`)
	return (raw as ProviderStatus | null) ?? 'ok'
}

export async function setProviderStatus(
	kv: KVNamespace,
	providerName: string,
	status: ProviderStatus,
	ttl = PROVIDER_STATUS_TTL,
): Promise<void> {
	await kv.put(`provider:${providerName}`, status, {expirationTtl: ttl})
}
