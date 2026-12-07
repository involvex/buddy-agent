/**
 * D1 CRUD layer — structured, durable, cross-session storage.
 *
 * All writes are fire-and-forget (called inside waitUntil) so they never
 * block the hot path.  Reads are used for cross-session history lookups
 * and admin queries.
 */

export interface D1User {
	id: string
	platform: string
	display_name: string | null
	preferences: string // JSON
	created_at: number
	updated_at: number
}

export interface D1Conversation {
	id: string
	user_id: string
	platform: string
	platform_thread_id: string | null
	started_at: number
	last_active: number
	summary: string | null
	metadata: string // JSON
}

export interface D1Message {
	id: string
	conversation_id: string
	role: 'user' | 'assistant' | 'system'
	content: string
	provider_used: string | null
	model_used: string | null
	tokens_input: number | null
	tokens_output: number | null
	cost_usd: number | null
	created_at: number
}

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

// ─── Users ───────────────────────────────────────────────────────────────────

export async function upsertUser(
	db: D1Database,
	id: string,
	platform: string,
	displayName?: string,
): Promise<void> {
	const now = Math.floor(Date.now() / 1000)
	await db
		.prepare(
			`INSERT INTO users (id, platform, display_name, preferences, created_at, updated_at)
       VALUES (?1, ?2, ?3, '{}', ?4, ?4)
       ON CONFLICT(id) DO UPDATE SET
         display_name = COALESCE(?3, display_name),
         updated_at   = ?4`,
		)
		.bind(id, platform, displayName ?? null, now)
		.run()
}

export async function getUser(
	db: D1Database,
	id: string,
): Promise<D1User | null> {
	const row = await db
		.prepare('SELECT * FROM users WHERE id = ?1')
		.bind(id)
		.first<D1User>()
	return row ?? null
}

export async function updateUserPreferences(
	db: D1Database,
	id: string,
	preferences: Record<string, unknown>,
): Promise<void> {
	const now = Math.floor(Date.now() / 1000)
	await db
		.prepare(`UPDATE users SET preferences = ?2, updated_at = ?3 WHERE id = ?1`)
		.bind(id, JSON.stringify(preferences), now)
		.run()
}

// ─── Conversations ────────────────────────────────────────────────────────────

export async function upsertConversation(
	db: D1Database,
	id: string,
	userId: string,
	platform: string,
	threadId?: string,
): Promise<void> {
	const now = Math.floor(Date.now() / 1000)
	await db
		.prepare(
			`INSERT INTO conversations
         (id, user_id, platform, platform_thread_id, started_at, last_active, metadata)
       VALUES (?1, ?2, ?3, ?4, ?5, ?5, '{}')
       ON CONFLICT(id) DO UPDATE SET last_active = ?5`,
		)
		.bind(id, userId, platform, threadId ?? null, now)
		.run()
}

export async function updateConversationSummary(
	db: D1Database,
	id: string,
	summary: string,
): Promise<void> {
	const now = Math.floor(Date.now() / 1000)
	await db
		.prepare(
			`UPDATE conversations SET summary = ?2, last_active = ?3 WHERE id = ?1`,
		)
		.bind(id, summary, now)
		.run()
}

// ─── Messages ─────────────────────────────────────────────────────────────────

export async function insertMessage(
	db: D1Database,
	id: string,
	conversationId: string,
	role: 'user' | 'assistant' | 'system',
	content: string,
	providerUsed?: string,
	modelUsed?: string,
	tokensInput?: number,
	tokensOutput?: number,
): Promise<void> {
	const now = Math.floor(Date.now() / 1000)
	await db
		.prepare(
			`INSERT OR IGNORE INTO messages
         (id, conversation_id, role, content, provider_used, model_used,
          tokens_input, tokens_output, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
		)
		.bind(
			id,
			conversationId,
			role,
			content,
			providerUsed ?? null,
			modelUsed ?? null,
			tokensInput ?? null,
			tokensOutput ?? null,
			now,
		)
		.run()
}

export async function getRecentMessages(
	db: D1Database,
	conversationId: string,
	limit = 20,
): Promise<D1Message[]> {
	const {results} = await db
		.prepare(
			`SELECT * FROM messages
       WHERE conversation_id = ?1
       ORDER BY created_at DESC
       LIMIT ?2`,
		)
		.bind(conversationId, limit)
		.all<D1Message>()
	return results.reverse()
}

// ─── User facts ───────────────────────────────────────────────────────────────

export async function upsertUserFact(
	db: D1Database,
	userId: string,
	category: string,
	key: string,
	value: string,
	sourceMsgId?: string,
): Promise<void> {
	const now = Math.floor(Date.now() / 1000)
	// user_facts.user_id REFERENCES users(id) — ensure parent row exists first.
	const platform = userId.includes(':')
		? (userId.split(':')[0] ?? 'cli')
		: 'cli'
	await upsertUser(db, userId, platform)

	await db
		.prepare(
			`INSERT INTO user_facts
         (id, user_id, category, key, value, source_msg, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
       ON CONFLICT(user_id, key) DO UPDATE SET
         value      = ?5,
         category   = ?3,
         source_msg = COALESCE(?6, source_msg),
         updated_at = ?7`,
		)
		.bind(
			crypto.randomUUID(),
			userId,
			category,
			key,
			value,
			sourceMsgId ?? null,
			now,
		)
		.run()
}

export async function getUserFacts(
	db: D1Database,
	userId: string,
): Promise<D1UserFact[]> {
	const {results} = await db
		.prepare(
			`SELECT * FROM user_facts WHERE user_id = ?1 ORDER BY updated_at DESC`,
		)
		.bind(userId)
		.all<D1UserFact>()
	return results
}

export async function deleteUserFact(
	db: D1Database,
	userId: string,
	factId: string,
): Promise<boolean> {
	const result = await db
		.prepare(`DELETE FROM user_facts WHERE id = ?1 AND user_id = ?2`)
		.bind(factId, userId)
		.run()
	return Number(result.meta.changes) > 0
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

export async function getUsageStats(
	db: D1Database,
	userId: string,
	limit = 50,
): Promise<D1UsageStat[]> {
	const {results} = await db
		.prepare(
			`SELECT * FROM usage_stats WHERE user_id = ?1
       ORDER BY date_bucket DESC, request_count DESC LIMIT ?2`,
		)
		.bind(userId, limit)
		.all<D1UsageStat>()
	return results
}

// ─── Usage stats ──────────────────────────────────────────────────────────────

export async function upsertUsageStat(
	db: D1Database,
	userId: string,
	provider: string,
	model: string,
	taskType: string,
	tokensIn: number,
	tokensOut: number,
): Promise<void> {
	const bucket = new Date().toISOString().slice(0, 10)
	const id = `${userId}-${provider}-${model}-${taskType}-${bucket}`
	await db
		.prepare(
			`INSERT INTO usage_stats
         (id, user_id, provider, model, task_type, tokens_in, tokens_out, date_bucket, request_count)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1)
       ON CONFLICT(id) DO UPDATE SET
         tokens_in     = tokens_in     + ?6,
         tokens_out    = tokens_out    + ?7,
         request_count = request_count + 1`,
		)
		.bind(id, userId, provider, model, taskType, tokensIn, tokensOut, bucket)
		.run()
}

// ─── Push tokens (Expo / mobile) ─────────────────────────────────────────────

export interface D1PushToken {
	user_id: string
	token: string
	platform: string
	updated_at: number
}

export async function upsertPushToken(
	db: D1Database,
	userId: string,
	token: string,
	platform = 'expo',
): Promise<void> {
	const now = Math.floor(Date.now() / 1000)
	const platformHint = userId.includes(':')
		? (userId.split(':')[0] ?? 'cli')
		: 'cli'
	await upsertUser(db, userId, platformHint)
	await db
		.prepare(
			`INSERT INTO push_tokens (user_id, token, platform, updated_at)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(user_id) DO UPDATE SET
         token = ?2,
         platform = ?3,
         updated_at = ?4`,
		)
		.bind(userId, token.trim(), platform, now)
		.run()
}

export async function getPushToken(
	db: D1Database,
	userId: string,
): Promise<string | null> {
	const row = await db
		.prepare(`SELECT token FROM push_tokens WHERE user_id = ?1`)
		.bind(userId)
		.first<{token: string}>()
	return row?.token ?? null
}

export async function listPushTokens(
	db: D1Database,
	limit = 200,
): Promise<D1PushToken[]> {
	const {results} = await db
		.prepare(`SELECT * FROM push_tokens ORDER BY updated_at DESC LIMIT ?1`)
		.bind(limit)
		.all<D1PushToken>()
	return results
}

export async function deletePushToken(
	db: D1Database,
	userId: string,
): Promise<boolean> {
	const result = await db
		.prepare(`DELETE FROM push_tokens WHERE user_id = ?1`)
		.bind(userId)
		.run()
	return result.meta.changes > 0
}
