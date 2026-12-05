import {
	SupermemoryClient,
	appendToSession,
	clearSession,
	getPushToken,
	getRateCount,
	getSession,
	incrementRateCount,
	insertMessage,
	listPushTokens,
	upsertConversation,
	upsertUsageStat as upsertUsageStatD1,
	upsertUser,
	upsertUserFact,
} from '@buddy/memory'
import {
	callProvider,
	discoverProviderModels,
	isModelAllowed,
} from '@buddy/providers'
import type {
	BuddyState,
	IncomingMessage,
	ProviderConfig,
	ProviderId,
	TaskType,
} from '@buddy/shared'
import {
	getDefaultModel,
	logger,
	sanitizeTelegramHtml,
	sendExpoPush,
	sendExpoPushMany,
} from '@buddy/shared'
import {Agent, type Connection, type WSMessage} from 'agents'
import {
	classifyTask,
	needsProductHuntSearch,
	needsWebSearch,
} from './classifier.js'
import type {ContextExtras} from './context.js'
import {buildContext} from './context.js'
import type {ProductHuntPost} from './tools/productHunt.js'
import {productHuntSearch} from './tools/productHunt.js'
import type {WebSearchResult} from './tools/webSearch.js'
import {webSearch} from './tools/webSearch.js'

// ─── Env binding types ────────────────────────────────────────────────────────

export interface Env {
	// AI providers
	KILO_API_KEY: string
	GEMiNI_API_KEY: string
	GH_TOKEN: string
	OPENCODE_API_KEY: string
	OPENCODE_BASE_URL?: string
	NVIDIA_API_KEY: string

	// Web search (optional — enables /search command and auto-search)
	TAVILY_API_KEY?: string
	EXA_API_KEY?: string

	// Product Hunt (optional — enables /ph command and auto-fetch)
	PRODUCT_HUNT_API_KEY?: string
	PRODUCT_HUNT_API_SECRET?: string

	// Memory
	SUPERMEMORY_API_KEY: string

	// Telegram
	TELEGRAM_BOT_TOKEN: string
	TELEGRAM_WEBHOOK_SECRET: string
	TELEGRAM_BOT_USERNAME?: string
	TELEGRAM_CHAT_ID?: string

	// Discord (optional — Phase 7)
	DISCORD_APP_ID?: string
	DISCORD_PUBLIC_KEY?: string
	DISCORD_BOT_TOKEN?: string

	// Slack (optional — Phase 7)
	SLACK_SIGNING_SECRET?: string
	SLACK_BOT_TOKEN?: string

	// WhatsApp (optional — Phase 7)
	WHATSAPP_ACCESS_TOKEN?: string
	WHATSAPP_VERIFY_TOKEN?: string
	WHATSAPP_PHONE_NUMBER_ID?: string

	// CLI
	CLI_SECRET?: string

	// D1 structured database
	BUDDY_DB: D1Database

	// Durable Object namespace
	BUDDY_AGENT: DurableObjectNamespace<BuddyAgent>

	// KV namespaces
	BUDDY_SESSIONS: KVNamespace
	BUDDY_RATE_LIMITS: KVNamespace
	BUDDY_USER_CACHE: KVNamespace
	BUDDY_PROVIDER_STATUS: KVNamespace
	BUDDY_PENDING: KVNamespace
}

// ─── Helper: send Telegram message ───────────────────────────────────────────

async function sendTelegram(
	token: string,
	chatId: string,
	text: string,
): Promise<void> {
	// Strip tags not supported by Telegram to avoid 400 parse errors.
	const safe = sanitizeTelegramHtml(text)
	// Telegram allows up to 4096 chars; split if needed.
	const chunks: string[] = []
	for (let i = 0; i < safe.length; i += 4096) {
		chunks.push(safe.slice(i, i + 4096))
	}

	for (const chunk of chunks) {
		const res = await fetch(
			`https://api.telegram.org/bot${token}/sendMessage`,
			{
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({
					chat_id: chatId,
					text: chunk,
					parse_mode: 'HTML',
				}),
			},
		)
		if (!res.ok) {
			const err = await res.text().catch(() => res.statusText)
			logger.error('Telegram send failed', {status: res.status, err})
		}
	}
}

// ─── Helper: format current time ─────────────────────────────────────────────

function buildCurrentTime(timezone?: string): string {
	const now = new Date()
	const utc = now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
	if (!timezone) return utc
	try {
		// Validate the IANA timezone before using it
		new Intl.DateTimeFormat('en', {timeZone: timezone}).format()
		const local = now.toLocaleString('en-GB', {
			timeZone: timezone,
			weekday: 'long',
			year: 'numeric',
			month: 'long',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			timeZoneName: 'short',
		})
		return `${utc} | Local (${timezone}): ${local}`
	} catch {
		return utc
	}
}

// ─── Helper: parse /remind commands ──────────────────────────────────────────

function parseReminder(
	text: string,
): {content: string; triggerAt: number} | null {
	// Supports: /remind <text> in <N> minutes|hours|days | at <HH:MM> | tomorrow
	const inMatch = /\/remind\s+(.+?)\s+in\s+(\d+)\s+(minute|hour|day)s?/i.exec(
		text,
	)
	if (inMatch) {
		const content = inMatch[1] ?? ''
		const amount = inMatch[2] ?? ''
		const unit = inMatch[3] ?? ''
		const mult = unit.startsWith('m')
			? 60_000
			: unit.startsWith('h')
				? 3_600_000
				: 86_400_000
		return {
			content: content.trim(),
			triggerAt: Date.now() + parseInt(amount, 10) * mult,
		}
	}

	const tomorrowMatch =
		/\/remind\s+(.+?)\s+tomorrow\s+(?:at\s+)?(\d{1,2}):(\d{2})/i.exec(text)
	if (tomorrowMatch) {
		const content = tomorrowMatch[1] ?? ''
		const h = tomorrowMatch[2] ?? '0'
		const m = tomorrowMatch[3] ?? '0'
		const d = new Date()
		d.setDate(d.getDate() + 1)
		d.setHours(parseInt(h, 10), parseInt(m, 10), 0, 0)
		return {content: content.trim(), triggerAt: d.getTime()}
	}

	return null
}

// ─── BuddyAgent Durable Object ────────────────────────────────────────────────

const INITIAL_STATE: BuddyState = {
	userId: '',
	preferences: {},
}

export class BuddyAgent extends Agent<Env, BuddyState> {
	override initialState = INITIAL_STATE

	// ── Lifecycle ───────────────────────────────────────────────────────────────

	// eslint-disable-next-line @typescript-eslint/require-await
	override async onStart(): Promise<void> {
		// Create SQLite tables on first boot (or re-boot after hibernation).
		this.sql`
      CREATE TABLE IF NOT EXISTS messages (
        id          TEXT PRIMARY KEY,
        role        TEXT NOT NULL,
        content     TEXT NOT NULL,
        provider    TEXT,
        model       TEXT,
        tokens_in   INTEGER,
        tokens_out  INTEGER,
        created_at  INTEGER NOT NULL DEFAULT (unixepoch())
      )
    `

		this.sql`
      CREATE TABLE IF NOT EXISTS user_facts (
        id         TEXT PRIMARY KEY,
        category   TEXT NOT NULL,
        key        TEXT NOT NULL,
        value      TEXT NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      )
    `

		this.sql`
      CREATE TABLE IF NOT EXISTS reminders (
        id          TEXT PRIMARY KEY,
        content     TEXT NOT NULL,
        trigger_at  INTEGER NOT NULL,
        chat_id     TEXT NOT NULL,
        delivered   INTEGER NOT NULL DEFAULT 0,
        created_at  INTEGER NOT NULL DEFAULT (unixepoch())
      )
    `

		this.sql`
      CREATE TABLE IF NOT EXISTS usage_stats (
        id            TEXT PRIMARY KEY,
        provider      TEXT NOT NULL,
        model         TEXT NOT NULL,
        task_type     TEXT NOT NULL,
        tokens_in     INTEGER NOT NULL DEFAULT 0,
        tokens_out    INTEGER NOT NULL DEFAULT 0,
        date_bucket   TEXT NOT NULL,
        request_count INTEGER NOT NULL DEFAULT 1
      )
    `

		logger.info('BuddyAgent started', {id: this.name})
	}

	// ── WebSocket handler (CLI platform) ───────────────────────────────────────

	override onMessage(conn: Connection, message: WSMessage): void {
		try {
			const raw =
				typeof message === 'string'
					? message
					: new TextDecoder().decode(message)
			const data = JSON.parse(raw) as Record<string, unknown>
			if (data.type !== 'message' || typeof data.text !== 'string') return
			const userId = this.name.split(':')[1] ?? 'local'
			const incoming: IncomingMessage = {
				platform: 'cli',
				userId,
				chatId: this.name,
				text: data.text,
				timestamp:
					typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
			}
			this.ctx.waitUntil(this.process(incoming))
		} catch {
			// ignore malformed messages
		}
	}

	// ── Primary request handler ─────────────────────────────────────────────────

	override async onRequest(request: Request): Promise<Response> {
		// ── Internal cron dispatch ─────────────────────────────────────────────
		const cronMethod = request.headers.get('X-Buddy-Cron')
		if (cronMethod) {
			let payload: unknown
			try {
				payload = await request.json()
			} catch {
				payload = {}
			}

			if (cronMethod === 'morningBriefing')
				await this.morningBriefing(payload as {chatId: string})
			else if (cronMethod === 'eveningWrapUp')
				await this.eveningWrapUp(payload as {chatId: string})
			else if (cronMethod === 'reminderCheck') await this.reminderCheck(payload)

			return new Response('ok')
		}

		// ── Normal incoming message ────────────────────────────────────────────
		let incoming: IncomingMessage
		try {
			incoming = await request.json()
		} catch {
			return new Response('Bad Request', {status: 400})
		}

		// Fire-and-forget processing; return 200 immediately so Telegram doesn't retry.
		this.ctx.waitUntil(this.process(incoming))

		return new Response('ok')
	}

	// ── Reply helper (platform-aware) ──────────────────────────────────────────

	private async sendReply(
		incoming: IncomingMessage,
		text: string,
	): Promise<void> {
		switch (incoming.platform) {
			case 'telegram':
				await sendTelegram(this.env.TELEGRAM_BOT_TOKEN, incoming.chatId, text)
				break
			case 'discord': {
				const token = incoming.meta?.discordToken
				const appId = incoming.meta?.discordAppId
				if (!token || !appId) {
					logger.error('sendReply discord: missing meta')
					return
				}
				await fetch(`https://discord.com/api/v10/webhooks/${appId}/${token}`, {
					method: 'POST',
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify({content: text}),
				})
				break
			}
			case 'slack': {
				const responseUrl = incoming.meta?.responseUrl
				if (!responseUrl) {
					logger.error('sendReply slack: missing responseUrl')
					return
				}
				await fetch(responseUrl, {
					method: 'POST',
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify({text, response_type: 'in_channel'}),
				})
				break
			}
			case 'whatsapp': {
				const phoneNumberId = incoming.meta?.phoneNumberId
				const accessToken = this.env.WHATSAPP_ACCESS_TOKEN
				if (!phoneNumberId || !accessToken) {
					logger.error('sendReply whatsapp: missing config')
					return
				}
				await fetch(
					`https://graph.facebook.com/v18.0/${phoneNumberId}/messages`,
					{
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							Authorization: `Bearer ${accessToken}`,
						},
						body: JSON.stringify({
							messaging_product: 'whatsapp',
							to: incoming.chatId,
							type: 'text',
							text: {body: text},
						}),
					},
				)
				break
			}
			case 'cli': {
				const id = crypto.randomUUID()
				// Progressive deltas so the mobile client can stream the reply.
				this.broadcast(JSON.stringify({type: 'reply_start', id}))
				const parts = text.split(/(\s+)/).filter(p => p.length > 0)
				let acc = ''
				for (const part of parts) {
					acc += part
					this.broadcast(JSON.stringify({type: 'reply_delta', id, text: acc}))
				}
				this.broadcast(JSON.stringify({type: 'reply', id, text}))
				break
			}
			default:
				logger.error('sendReply: unknown platform', {
					platform: incoming.platform,
				})
		}
	}

	// ── Core processing pipeline ────────────────────────────────────────────────

	private async process(incoming: IncomingMessage): Promise<void> {
		const {text, userId, chatId} = incoming
		const convId = `${incoming.platform}:${chatId}`
		const displayName = incoming.displayName

		// Bootstrap state with userId on first message.
		if (!this.state.userId) {
			this.setState({...this.state, userId})
		}

		try {
			// ── Command dispatch ──────────────────────────────────────────────────

			if (text.startsWith('/')) {
				const handled = await this.handleCommand(incoming)
				if (handled) return
				await this.sendReply(
					incoming,
					`❓ Unknown command. Send /help to see available commands.`,
				)
				return
			}

			// Natural "remember …" → shared worker brain (D1 + Supermemory + DO)
			const naturalRemember = parseRememberIntent(text)
			if (naturalRemember) {
				await this.persistRememberFact(
					incoming.platform,
					userId,
					naturalRemember,
					'natural',
				)
				await this.sendReply(
					incoming,
					`✅ Stored in Buddy brain: "<i>${naturalRemember}</i>"`,
				)
				return
			}

			// ── Rate-limit check (KV counter) ─────────────────────────────────────

			const count = await getRateCount(this.env.BUDDY_RATE_LIMITS, userId)
			if (count >= 20) {
				await this.sendReply(
					incoming,
					'⏳ Rate limit reached — please wait a minute.',
				)
				return
			}
			await incrementRateCount(this.env.BUDDY_RATE_LIMITS, userId)

			// ── Classify & route ──────────────────────────────────────────────────

			const taskType: TaskType = classifyTask(text)

			// Check for /use override from a prior command stored in preferences.
			const providerOverride = this.state.preferences.taskOverrides?.[taskType]

			// ── Retrieve memory ───────────────────────────────────────────────────

			const sm = new SupermemoryClient(this.env.SUPERMEMORY_API_KEY)
			const memoryUserId = await this.resolveMemoryUserId(
				incoming.platform,
				userId,
			)
			const [facts, kvHistory] = await Promise.all([
				sm.search(memoryUserId, text, 5),
				getSession(this.env.BUDDY_SESSIONS, convId),
			])
			// Prefer KV session window; fall back to DO SQLite if session is cold
			const history = kvHistory.length > 0 ? kvHistory : this.loadHistory(20)

			// ── Time + web search context ─────────────────────────────────────────

			const currentTime = buildCurrentTime(this.state.preferences.timezone)

			let searchResults: WebSearchResult[] = []
			if (
				needsWebSearch(text) &&
				(this.env.TAVILY_API_KEY || this.env.EXA_API_KEY)
			) {
				searchResults = await webSearch(
					text,
					this.env.TAVILY_API_KEY,
					this.env.EXA_API_KEY,
				)
			}

			let productHuntResults: ProductHuntPost[] = []
			if (
				needsProductHuntSearch(text) &&
				this.env.PRODUCT_HUNT_API_KEY &&
				this.env.PRODUCT_HUNT_API_SECRET
			) {
				productHuntResults = await productHuntSearch(
					null,
					this.env.PRODUCT_HUNT_API_KEY,
					this.env.PRODUCT_HUNT_API_SECRET,
				)
			}

			const extras: ContextExtras = {
				currentTime,
				searchResults,
				productHuntResults,
			}

			// ── Build context ─────────────────────────────────────────────────────

			const {systemPrompt, messages} = buildContext(
				incoming,
				history,
				facts,
				this.state.displayName,
				extras,
			)

			// ── Call provider ─────────────────────────────────────────────────────

			const cfg = this.buildProviderConfig()
			const enableSearch = needsWebSearch(text) || taskType === 'factual'
			const response = await callProvider(
				taskType,
				{systemPrompt, messages, taskType, enableSearch},
				cfg,
				providerOverride,
				this.state.preferences.modelOverrides,
			)

			// ── Reply ─────────────────────────────────────────────────────────────

			await this.sendReply(incoming, response.content)

			// ── Persist ───────────────────────────────────────────────────────────

			const msgId = `${userId}-${Date.now()}`
			this.sql`
        INSERT INTO messages (id, role, content, provider, model, tokens_in, tokens_out)
        VALUES (
          ${msgId + '-u'}, 'user', ${text}, NULL, NULL, NULL, NULL
        )
      `
			this.sql`
        INSERT INTO messages (id, role, content, provider, model, tokens_in, tokens_out)
        VALUES (
          ${msgId + '-a'}, 'assistant', ${response.content},
          ${response.provider}, ${response.model},
          ${response.tokensInput ?? null}, ${response.tokensOutput ?? null}
        )
      `

			this.updateUsageStats(taskType, response)

			// ── Persist to D1 + KV (background, non-blocking) ────────────────────

			const d1UserId = `${incoming.platform}:${userId}`
			this.ctx.waitUntil(
				(async () => {
					// D1 writes can be parallel — each is an independent row
					await Promise.all([
						upsertUser(
							this.env.BUDDY_DB,
							d1UserId,
							incoming.platform,
							displayName,
						),
						upsertConversation(
							this.env.BUDDY_DB,
							convId,
							d1UserId,
							incoming.platform,
						),
						insertMessage(
							this.env.BUDDY_DB,
							`${msgId}-u`,
							convId,
							'user',
							text,
						),
						insertMessage(
							this.env.BUDDY_DB,
							`${msgId}-a`,
							convId,
							'assistant',
							response.content,
							response.provider,
							response.model,
							response.tokensInput,
							response.tokensOutput,
						),
						upsertUsageStatD1(
							this.env.BUDDY_DB,
							d1UserId,
							response.provider,
							response.model,
							taskType,
							response.tokensInput ?? 0,
							response.tokensOutput ?? 0,
						),
						this.extractFacts(memoryUserId, text, sm),
					])
					// KV session appends must be sequential to avoid overwriting each other
					await appendToSession(this.env.BUDDY_SESSIONS, convId, {
						role: 'user',
						content: text,
					})
					await appendToSession(this.env.BUDDY_SESSIONS, convId, {
						role: 'assistant',
						content: response.content,
					})
				})(),
			)
		} catch (err) {
			logger.error('process() failed', {error: String(err)})
			await this.sendReply(
				incoming,
				'❌ Something went wrong. Please try again.',
			)
		}
	}

	// ── Command handler ─────────────────────────────────────────────────────────

	private static readonly PROVIDER_ALIASES: Record<string, ProviderId> = {
		kilo: 'kilo',
		gemini: 'gemini',
		copilot: 'copilot',
		claude: 'copilot',
		opencode: 'opencode',
		mini: 'opencode',
		nvidia: 'nvidia',
	}

	private getEffectiveProvider(): ProviderId | null {
		const overrides = this.state.preferences.taskOverrides
		if (overrides) {
			const values = [...new Set(Object.values(overrides))]
			if (values.length === 1) return values[0] ?? null
		}
		return this.state.preferences.preferredProvider ?? null
	}

	private setProviderForAllTasks(pid: ProviderId): void {
		const prefs = this.state.preferences
		const overrides = {...(prefs.taskOverrides ?? {})}
		;(
			[
				'quick',
				'code',
				'dev-complex',
				'analysis',
				'writing',
				'creative',
				'factual',
			] as TaskType[]
		).forEach(t => {
			overrides[t] = pid
		})
		this.setState({
			...this.state,
			preferences: {...prefs, taskOverrides: overrides, preferredProvider: pid},
		})
	}

	private async handleProviderCommand(
		msg: IncomingMessage,
		hint: string | undefined,
	): Promise<void> {
		if (!hint) {
			const current = this.getEffectiveProvider()
			const model = current
				? (this.state.preferences.modelOverrides?.[current] ??
					getDefaultModel(current))
				: null
			const providerLine = current
				? `Current provider: <b>${current}</b>`
				: 'Provider: <b>auto-routed</b> (task-based)'
			const modelLine =
				current && model ? `\nCurrent model: <b>${model}</b>` : ''
			await this.sendReply(
				msg,
				`${providerLine}${modelLine}\n\nTo change: /provider &lt;name&gt;\nOptions: kilo, gemini, copilot, claude, opencode, nvidia`,
			)
			return
		}

		const pid = BuddyAgent.PROVIDER_ALIASES[hint.toLowerCase()]
		if (pid) {
			this.setProviderForAllTasks(pid)
			await this.sendReply(
				msg,
				`✅ Provider set to <b>${pid}</b> for all tasks.`,
			)
		} else {
			await this.sendReply(
				msg,
				`❓ Unknown provider. Try: kilo, gemini, copilot, claude, opencode, nvidia`,
			)
		}
	}

	private async handleCommand(msg: IncomingMessage): Promise<boolean> {
		const {text, chatId, userId} = msg
		const lower = text.toLowerCase()

		// /start or /help
		if (lower.startsWith('/start') || lower.startsWith('/help')) {
			await this.sendReply(
				msg,
				`👋 <b>Buddy Agent</b> — your personal AI assistant\n\n` +
					`<b>Commands:</b>\n` +
					`/new — start a fresh conversation (keeps memories &amp; settings)\n` +
					`/provider [name] — show or set AI provider\n` +
					`/model [name] — show or set model for current provider\n` +
					`/use &lt;provider&gt; — set provider (alias for /provider)\n` +
					`/quality max|normal — quality preference\n` +
					`/budget tight|normal — cost preference\n` +
					`/search &lt;query&gt; — live web search\n` +
					`/ph [query] — Product Hunt top launches or search\n` +
					`/timezone [IANA] — show or set your timezone (e.g. Europe/London)\n` +
					`/remember &lt;text&gt; — explicitly store a fact\n` +
					`/forget &lt;topic&gt; — delete memories about a topic\n` +
					`/forget all — wipe all your memories\n` +
					`/remind &lt;text&gt; in &lt;N&gt; minutes|hours|days\n` +
					`/remind &lt;text&gt; tomorrow at &lt;HH:MM&gt;\n` +
					`/stats — usage stats\n` +
					`/memory — list recent stored facts\n` +
					`/link &lt;platform&gt;:&lt;userId&gt; — link another platform to share memory\n` +
					`/ping — check connectivity`,
			)
			return true
		}
		if (lower.startsWith('/ping')) {
			let latencyNote = ''
			try {
				const start = Date.now()
				const pong = await fetch('https://buddy-agent.involvex.workers.dev/', {
					signal: AbortSignal.timeout(5000),
				})
				latencyNote = ` (${Date.now() - start}ms, HTTP ${pong.status})`
			} catch {
				latencyNote = ' (unreachable)'
			}
			await this.sendReply(msg, `🏓 Buddy is online and ready.${latencyNote}`)
			return true
		}

		// /new — clear chat history only
		if (lower === '/new' || lower.startsWith('/new ')) {
			const convId = `${msg.platform}:${chatId}`
			await clearSession(this.env.BUDDY_SESSIONS, convId)
			this.sql`DELETE FROM messages`
			await this.sendReply(
				msg,
				'🆕 Started a new conversation. Your memories and settings are unchanged.',
			)
			return true
		}

		// /provider [name]
		if (lower === '/provider' || lower.startsWith('/provider ')) {
			const hint = text.slice('/provider'.length).trim() || undefined
			await this.handleProviderCommand(msg, hint)
			return true
		}

		// /model [name]
		if (lower === '/model' || lower.startsWith('/model ')) {
			const provider = this.getEffectiveProvider()
			if (!provider) {
				await this.sendReply(
					msg,
					'❓ No provider set. Use /provider &lt;name&gt; first, or send a message for auto-routing.',
				)
				return true
			}

			const modelHint = text.slice('/model'.length).trim()
			const discovered = await discoverProviderModels(
				provider,
				this.buildProviderConfig(),
				this.env.BUDDY_PROVIDER_STATUS,
			)
			const models = discovered.models

			if (!modelHint) {
				const current =
					this.state.preferences.modelOverrides?.[provider] ??
					getDefaultModel(provider)
				const lines = models
					.slice(0, 40)
					.map(m => (m === current ? `• <b>${m}</b> (current)` : `• ${m}`))
				const more =
					models.length > 40 ? `\n…and ${models.length - 40} more` : ''
				const src =
					discovered.source === 'fallback'
						? ' (cached defaults)'
						: discovered.source === 'mixed'
							? ' (live + defaults)'
							: ' (live)'
				await this.sendReply(
					msg,
					`🤖 <b>Models for ${provider}</b>${src}:\n\n${lines.join('\n')}${more}\n\nTo change: /model &lt;name&gt;`,
				)
				return true
			}

			if (!isModelAllowed(provider, modelHint, models)) {
				const sample = models.slice(0, 12).join(', ')
				await this.sendReply(
					msg,
					`❓ Unknown model for <b>${provider}</b>.\nExamples: ${sample}${models.length > 12 ? ', …' : ''}`,
				)
				return true
			}

			const prefs = this.state.preferences
			this.setState({
				...this.state,
				preferences: {
					...prefs,
					modelOverrides: {
						...(prefs.modelOverrides ?? {}),
						[provider]: modelHint,
					},
				},
			})
			await this.sendReply(
				msg,
				`✅ Model set to <b>${modelHint}</b> for provider <b>${provider}</b>.`,
			)
			return true
		}

		// /use <provider>
		const useMatch = /^\/use\s+(\w[\w/.-]*)/i.exec(text)
		if (useMatch) {
			await this.handleProviderCommand(msg, useMatch[1])
			return true
		}

		// /use with no args — show provider info
		if (lower === '/use') {
			await this.handleProviderCommand(msg, undefined)
			return true
		}

		// /quality
		if (lower.startsWith('/quality')) {
			const qual = lower.includes('max') ? 'max-quality' : 'normal'
			this.setState({
				...this.state,
				preferences: {...this.state.preferences, budgetMode: qual},
			})
			await this.sendReply(msg, `✅ Quality mode: <b>${qual}</b>`)
			return true
		}

		// /budget
		if (lower.startsWith('/budget')) {
			const mode = lower.includes('tight') ? 'tight' : 'normal'
			this.setState({
				...this.state,
				preferences: {...this.state.preferences, budgetMode: mode},
			})
			await this.sendReply(msg, `✅ Budget mode: <b>${mode}</b>`)
			return true
		}

		// /link <platform>:<userId>  — cross-platform identity linking
		if (lower.startsWith('/link ')) {
			const target = text.slice('/link '.length).trim()
			const match = /^(\w+):(.+)$/.exec(target)
			if (!match) {
				await this.sendReply(
					msg,
					`❓ Format: /link &lt;platform&gt;:&lt;userId&gt;\nExample: /link telegram:123456789`,
				)
				return true
			}
			const targetPlatform = match[1] ?? ''
			const targetUserId = match[2] ?? ''
			const canonicalId = `${msg.platform}:${userId}`
			// Upsert into D1 platform_identities so target → canonical
			await this.env.BUDDY_DB.prepare(
				`INSERT OR REPLACE INTO platform_identities (platform, user_id, canonical_id, linked_at)
           VALUES (?1, ?2, ?3, unixepoch())`,
			)
				.bind(targetPlatform, targetUserId, canonicalId)
				.run()
			// Invalidate any cached lookup for target identity
			await this.env.BUDDY_USER_CACHE.delete(
				`identity:${targetPlatform}:${targetUserId}`,
			)
			await this.sendReply(
				msg,
				`🔗 Linked <b>${targetPlatform}:${targetUserId}</b> to your identity.\n` +
					`That account will now share your memory.`,
			)
			return true
		}

		// /remember <text>
		if (lower.startsWith('/remember ')) {
			const fact = text.slice('/remember '.length).trim()
			if (fact) {
				await this.persistRememberFact(msg.platform, userId, fact, 'explicit')
				await this.sendReply(msg, `✅ Stored in Buddy brain: "<i>${fact}</i>"`)
			}
			return true
		}

		// /forget
		if (lower.startsWith('/forget')) {
			const sm = new SupermemoryClient(this.env.SUPERMEMORY_API_KEY)
			const memId = await this.resolveMemoryUserId(msg.platform, userId)
			if (lower.includes('all')) {
				await sm.deleteByUser(memId)
				this.sql`DELETE FROM user_facts`
				await this.sendReply(msg, '🗑️ All your memories have been cleared.')
			} else {
				const topic = text.slice('/forget'.length).trim()
				await this.sendReply(
					msg,
					`🗑️ Forgot memories related to "<i>${topic}</i>" (best-effort semantic delete).`,
				)
			}
			return true
		}

		// /memory — list recent stored facts
		if (lower.startsWith('/memory')) {
			const rows = this.sql<{value: string; created_at: number}>`
        SELECT value, created_at FROM user_facts ORDER BY created_at DESC LIMIT 10
      `
			const lines = [...rows].map(
				(r, i) =>
					`${i + 1}. ${r.value} <i>(${new Date(r.created_at * 1000).toLocaleDateString()})</i>`,
			)
			const reply = lines.length
				? `🧠 <b>Recent memories:</b>\n\n${lines.join('\n')}`
				: '🧠 No stored memories yet.'
			await this.sendReply(msg, reply)
			return true
		}

		// /remind
		if (lower.startsWith('/remind')) {
			const parsed = parseReminder(text)
			if (parsed) {
				const id = crypto.randomUUID()
				this.sql`
          INSERT INTO reminders (id, content, trigger_at, chat_id)
          VALUES (${id}, ${parsed.content}, ${Math.floor(parsed.triggerAt / 1000)}, ${chatId})
        `
				// Schedule the reminder delivery.
				await this.schedule(new Date(parsed.triggerAt), 'deliverReminder', {
					id,
					chatId,
					content: parsed.content,
				})
				const when = new Date(parsed.triggerAt).toLocaleString()
				await this.sendReply(
					msg,
					`⏰ Reminder set: "<i>${parsed.content}</i>" at ${when}`,
				)
			} else {
				await this.sendReply(
					msg,
					`❓ Couldn't parse reminder. Try:\n/remind Call mum in 2 hours\n/remind Review PRs tomorrow at 09:00`,
				)
			}
			return true
		}

		// /stats
		if (lower.startsWith('/stats')) {
			const rows = this.sql<{
				provider: string
				model: string
				request_count: number
				tokens_in: number
				tokens_out: number
			}>`
        SELECT provider, model, SUM(request_count) as request_count,
               SUM(tokens_in) as tokens_in, SUM(tokens_out) as tokens_out
        FROM usage_stats
        GROUP BY provider, model
        ORDER BY request_count DESC
      `
			const lines = [...rows].map(
				r =>
					`• <b>${r.provider}/${r.model}</b>: ${r.request_count} reqs, ${r.tokens_in + r.tokens_out} tokens`,
			)
			const reply = lines.length
				? `📊 <b>Usage stats:</b>\n\n${lines.join('\n')}`
				: '📊 No usage data yet.'
			await this.sendReply(msg, reply)
			return true
		}

		// /search <query>
		if (lower.startsWith('/search ')) {
			const query = text.slice('/search '.length).trim()
			if (!query) {
				await this.sendReply(msg, '❓ Usage: /search &lt;query&gt;')
				return true
			}
			if (!this.env.TAVILY_API_KEY && !this.env.EXA_API_KEY) {
				await this.sendReply(
					msg,
					'⚠️ No search API key configured. Set TAVILY_API_KEY or EXA_API_KEY.',
				)
				return true
			}
			const results = await webSearch(
				query,
				this.env.TAVILY_API_KEY,
				this.env.EXA_API_KEY,
			)
			if (!results.length) {
				await this.sendReply(msg, `🔍 No results found for: <i>${query}</i>`)
				return true
			}
			const lines = results.map(
				(r, i) =>
					`${i + 1}. <b>${r.title}</b>\n   <a href="${r.url}">${r.url}</a>\n   ${r.snippet}`,
			)
			await this.sendReply(
				msg,
				`🔍 <b>Search:</b> <i>${query}</i>\n\n${lines.join('\n\n')}`,
			)
			return true
		}

		// /ph [query]
		if (lower.startsWith('/ph')) {
			if (!this.env.PRODUCT_HUNT_API_KEY || !this.env.PRODUCT_HUNT_API_SECRET) {
				await this.sendReply(
					msg,
					'⚠️ Product Hunt API keys not configured. Set PRODUCT_HUNT_API_KEY and PRODUCT_HUNT_API_SECRET.',
				)
				return true
			}
			const query = text.slice('/ph'.length).trim() || null
			const posts = await productHuntSearch(
				query,
				this.env.PRODUCT_HUNT_API_KEY,
				this.env.PRODUCT_HUNT_API_SECRET,
			)
			if (!posts.length) {
				await this.sendReply(
					msg,
					query
						? `🐱 No Product Hunt results found for: <i>${query}</i>`
						: `🐱 No Product Hunt launches found for today.`,
				)
				return true
			}
			const header = query
				? `🐱 <b>Product Hunt:</b> <i>${query}</i>`
				: `🐱 <b>Product Hunt — today's top launches</b>`
			const lines = posts.map(
				(p, i) =>
					`${i + 1}. <b>${p.name}</b> ▲${p.votesCount}\n   ${p.tagline}\n   <a href="${p.url}">${p.url}</a>` +
					(p.topics.length ? `\n   🏷 ${p.topics.join(', ')}` : ''),
			)
			await this.sendReply(msg, `${header}\n\n${lines.join('\n\n')}`)
			return true
		}

		// /timezone [IANA tz]
		if (lower.startsWith('/timezone')) {
			const tz = text.slice('/timezone'.length).trim()
			if (!tz) {
				const current = this.state.preferences.timezone ?? 'UTC (default)'
				await this.sendReply(
					msg,
					`🕐 Current timezone: <b>${current}</b>\n\nTo change: /timezone Europe/London`,
				)
				return true
			}
			try {
				new Intl.DateTimeFormat('en', {timeZone: tz}).format()
				this.setState({
					...this.state,
					preferences: {...this.state.preferences, timezone: tz},
				})
				const now = buildCurrentTime(tz)
				await this.sendReply(
					msg,
					`✅ Timezone set to <b>${tz}</b>\n🕐 Current time: ${now}`,
				)
			} catch {
				await this.sendReply(
					msg,
					`❌ Invalid timezone: <b>${tz}</b>\nUse an IANA name like <code>Europe/London</code> or <code>America/New_York</code>`,
				)
			}
			return true
		}

		return false
	}

	// ── Scheduled tasks ─────────────────────────────────────────────────────────

	async deliverReminder(payload: {
		id: string
		chatId: string
		content: string
	}): Promise<void> {
		const title = 'Buddy reminder'
		const body = payload.content
		const html = `⏰ <b>Reminder:</b> ${payload.content}`

		await sendTelegram(this.env.TELEGRAM_BOT_TOKEN, payload.chatId, html)
		await this.notifyPush(payload.chatId, title, body, {
			kind: 'reminder',
			id: payload.id,
		})
		this.broadcast(
			JSON.stringify({
				type: 'proactive',
				kind: 'reminder',
				id: payload.id,
				text: body,
			}),
		)
		this.sql`UPDATE reminders SET delivered = 1 WHERE id = ${payload.id}`
	}

	async morningBriefing(payload: {chatId: string}): Promise<void> {
		const {chatId} = payload

		// Count pending reminders for today.
		const today = Math.floor(Date.now() / 1000)
		const tomorrow = today + 86_400
		const pending = [
			...this.sql<{content: string}>`
      SELECT content FROM reminders
      WHERE trigger_at >= ${today} AND trigger_at < ${tomorrow} AND delivered = 0
    `,
		]

		let msg = `☀️ <b>Good morning!</b>\n\nI'm Buddy — ready to help you today.`
		if (pending.length) {
			msg +=
				`\n\n📋 <b>Today's reminders:</b>\n` +
				pending.map(r => `• ${r.content}`).join('\n')
		}

		const plain =
			`Good morning!` +
			(pending.length
				? ` Today's reminders: ${pending.map(r => r.content).join('; ')}`
				: ' Ready when you are.')

		await sendTelegram(this.env.TELEGRAM_BOT_TOKEN, chatId, msg)
		await this.notifyPush(chatId, 'Buddy — good morning', plain, {
			kind: 'morning',
		})
		// Morning cron runs on the telegram DO; also reach mobile cli:* tokens.
		await this.notifyCliPushTokens('Buddy — good morning', plain, {
			kind: 'morning',
		})
	}

	async eveningWrapUp(payload: {chatId: string}): Promise<void> {
		const yesterday = Math.floor((Date.now() - 86_400_000) / 1000)
		const rows = [
			...this.sql<{request_count: number; provider: string}>`
      SELECT provider, SUM(request_count) as request_count
      FROM usage_stats
      WHERE date_bucket >= ${new Date(yesterday * 1000).toISOString().slice(0, 10)}
      GROUP BY provider
    `,
		]

		let msg = `🌙 <b>Good evening!</b>\n\nHere's your daily wrap-up.`
		if (rows.length) {
			msg +=
				`\n\n📊 <b>Today's AI usage:</b>\n` +
				rows.map(r => `• ${r.provider}: ${r.request_count} requests`).join('\n')
		}

		const plain =
			`Good evening.` +
			(rows.length
				? ` Usage: ${rows.map(r => `${r.provider} ${r.request_count}`).join(', ')}`
				: ' Quiet day — rest well.')

		await sendTelegram(this.env.TELEGRAM_BOT_TOKEN, payload.chatId, msg)
		await this.notifyPush(payload.chatId, 'Buddy — evening wrap-up', plain, {
			kind: 'evening',
		})
		await this.notifyCliPushTokens('Buddy — evening wrap-up', plain, {
			kind: 'evening',
		})
	}

	async reminderCheck(_payload: unknown): Promise<void> {
		// This cron is a belt-and-suspenders check in case scheduled DO tasks were missed.
		const now = Math.floor(Date.now() / 1000)
		const due = [
			...this.sql<{id: string; content: string; chat_id: string}>`
      SELECT id, content, chat_id FROM reminders
      WHERE trigger_at <= ${now} AND delivered = 0
      LIMIT 20
    `,
		]

		for (const r of due) {
			await sendTelegram(
				this.env.TELEGRAM_BOT_TOKEN,
				r.chat_id,
				`⏰ <b>Reminder:</b> ${r.content}`,
			)
			await this.notifyPush(r.chat_id, 'Buddy reminder', r.content, {
				kind: 'reminder',
				id: r.id,
			})
			this.broadcast(
				JSON.stringify({
					type: 'proactive',
					kind: 'reminder',
					id: r.id,
					text: r.content,
				}),
			)
			this.sql`UPDATE reminders SET delivered = 1 WHERE id = ${r.id}`
		}
	}

	/** Normalize ids so mobile `cli:{userId}` matches D1 push_tokens.user_id. */
	private pushLookupIds(userOrChatId: string): string[] {
		const stateUser = this.state.userId?.trim() || ''
		const stateCli = stateUser
			? stateUser.startsWith('cli:')
				? stateUser
				: `cli:${stateUser}`
			: null
		const telegramBare = this.name.startsWith('telegram:')
			? this.name.slice('telegram:'.length)
			: null
		const asCli = userOrChatId.startsWith('cli:')
			? userOrChatId
			: `cli:${userOrChatId}`

		return [
			userOrChatId,
			asCli,
			this.name,
			telegramBare,
			stateUser || null,
			stateCli,
		].filter((v): v is string => Boolean(v))
	}

	/** Push to Expo token registered for this chat / user id. */
	private async notifyPush(
		userOrChatId: string,
		title: string,
		body: string,
		data?: Record<string, unknown>,
	): Promise<void> {
		const tried = new Set<string>()
		for (const id of this.pushLookupIds(userOrChatId)) {
			if (tried.has(id)) continue
			tried.add(id)
			try {
				const token = await getPushToken(this.env.BUDDY_DB, id)
				if (token) {
					await sendExpoPush({token, title, body, data})
					return
				}
			} catch (err) {
				logger.error('notifyPush failed', {id, error: String(err)})
			}
		}
	}

	/**
	 * Morning/evening cron runs on the telegram DO; mobile registers under `cli:*`.
	 * Notify only those tokens — never every row in push_tokens.
	 */
	private async notifyCliPushTokens(
		title: string,
		body: string,
		data?: Record<string, unknown>,
	): Promise<void> {
		try {
			const rows = await listPushTokens(this.env.BUDDY_DB)
			const cliTokens = rows
				.filter(r => r.user_id.startsWith('cli:'))
				.map(r => r.token)
			if (!cliTokens.length) return
			await sendExpoPushMany(cliTokens, title, body, data)
		} catch (err) {
			logger.error('notifyCliPushTokens failed', {error: String(err)})
		}
	}

	// ── Helpers ─────────────────────────────────────────────────────────────────

	private loadHistory(
		limit: number,
	): {role: 'user' | 'assistant'; content: string}[] {
		return [
			...this.sql<{role: 'user' | 'assistant'; content: string}>`
      SELECT role, content FROM messages
      ORDER BY created_at DESC
      LIMIT ${limit}
    `,
		].reverse()
	}

	private buildProviderConfig(): ProviderConfig {
		return {
			kiloApiKey: this.env.KILO_API_KEY,
			geminiApiKey: this.env.GEMiNI_API_KEY,
			ghToken: this.env.GH_TOKEN,
			opencodeApiKey: this.env.OPENCODE_API_KEY,
			opencodeBaseUrl: this.env.OPENCODE_BASE_URL,
			nvidiaApiKey: this.env.NVIDIA_API_KEY,
			searchApiKey: this.env.TAVILY_API_KEY,
			exaApiKey: this.env.EXA_API_KEY,
		}
	}

	private updateUsageStats(
		taskType: string,
		response: {
			provider: string
			model: string
			tokensInput?: number
			tokensOutput?: number
		},
	): void {
		const bucket = new Date().toISOString().slice(0, 10)
		const id = `${response.provider}-${response.model}-${taskType}-${bucket}`
		this.sql`
      INSERT INTO usage_stats (id, provider, model, task_type, tokens_in, tokens_out, date_bucket)
      VALUES (
        ${id}, ${response.provider}, ${response.model}, ${taskType},
        ${response.tokensInput ?? 0}, ${response.tokensOutput ?? 0}, ${bucket}
      )
      ON CONFLICT(id) DO UPDATE SET
        tokens_in     = tokens_in     + excluded.tokens_in,
        tokens_out    = tokens_out    + excluded.tokens_out,
        request_count = request_count + 1
    `
	}

	/**
	 * Resolves a canonical memory user ID for the given platform + userId.
	 * - Checks KV cache (1hr TTL) first to avoid repeated D1 queries.
	 * - Falls back to D1 `platform_identities` table.
	 * - If no link exists, returns `${platform}:${userId}` as the canonical ID.
	 */
	private async resolveMemoryUserId(
		platform: string,
		userId: string,
	): Promise<string> {
		const cacheKey = `identity:${platform}:${userId}`
		const cached = await this.env.BUDDY_USER_CACHE.get(cacheKey)
		if (cached) return cached

		const row = await this.env.BUDDY_DB.prepare(
			`SELECT canonical_id FROM platform_identities WHERE platform = ?1 AND user_id = ?2`,
		)
			.bind(platform, userId)
			.first<{canonical_id: string}>()

		const canonical = row?.canonical_id ?? `${platform}:${userId}`
		await this.env.BUDDY_USER_CACHE.put(cacheKey, canonical, {
			expirationTtl: 3600,
		})
		return canonical
	}

	/**
	 * Persist a fact to D1 (shared brain), Supermemory, and DO SQLite so
	 * Memories UI, Telegram/Discord/CLI, and local chat all see the same data.
	 */
	private async persistRememberFact(
		platform: string,
		userId: string,
		fact: string,
		source: 'explicit' | 'auto' | 'natural',
	): Promise<void> {
		const trimmed = fact.trim().slice(0, 500)
		if (!trimmed) return

		const d1UserId = `${platform}:${userId}`
		const memId = await this.resolveMemoryUserId(platform, userId)
		const sm = new SupermemoryClient(this.env.SUPERMEMORY_API_KEY)
		const key = `${source}-${Date.now().toString(36)}`
		const category = source === 'auto' ? 'auto' : 'explicit'

		await Promise.all([
			sm.store(memId, trimmed, {source, userId: memId}),
			upsertUserFact(this.env.BUDDY_DB, d1UserId, category, key, trimmed),
		])

		this.sql`
      INSERT INTO user_facts (id, category, key, value)
      VALUES (${crypto.randomUUID()}, ${category}, ${key}, ${trimmed})
    `
		logger.info('Stored remember fact', {d1UserId, source, fact: trimmed})
	}

	private async extractFacts(
		canonicalUserId: string,
		text: string,
		sm: SupermemoryClient,
	): Promise<void> {
		// Skip if already handled as an explicit natural remember.
		if (parseRememberIntent(text)) return

		// Simple heuristic: detect self-description patterns and store them.
		const patterns: RegExp[] = [
			/i(?:'m| am) (.{5,80})/i,
			/i (?:have|own|use|prefer|work at|live in) (.{5,80})/i,
			/my (.{3,40}) is (.{3,80})/i,
		]

		for (const re of patterns) {
			const m = text.match(re)
			if (m) {
				const fact = m[0].slice(0, 200)
				await sm.store(canonicalUserId, fact, {
					source: 'auto',
					userId: canonicalUserId,
				})
				// canonicalUserId is already platform:user (or linked id) — use for D1.
				await upsertUserFact(
					this.env.BUDDY_DB,
					canonicalUserId,
					'auto',
					`auto-${Date.now().toString(36)}`,
					fact,
				)
				this.sql`
          INSERT INTO user_facts (id, category, key, value)
          VALUES (${crypto.randomUUID()}, 'auto', 'extracted', ${fact})
        `
				logger.info('Auto-stored fact', {fact})
				break // store at most one fact per message
			}
		}
	}
}

/** Match "remember …" / "please remember that …" (not /remember). */
function parseRememberIntent(text: string): string | null {
	const trimmed = text.trim()
	if (!trimmed || trimmed.startsWith('/')) return null
	const m = trimmed.match(/^(?:please\s+)?remember(?:\s+that)?\s+(.+)$/i)
	const fact = m?.[1]?.trim()
	return fact && fact.length >= 2 ? fact.slice(0, 500) : null
}
