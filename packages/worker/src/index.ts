import type {IncomingMessage} from '@buddy/shared'
import {BuddyAgent} from '@buddy/agent'
import type {Env} from '@buddy/agent'
import {getAgentByName} from 'agents'

export {BuddyAgent}

// ─── Telegram webhook helpers ────────────────────────────────────────────────

function verifyTelegramSecret(req: Request, env: Env): boolean {
	const secret = req.headers.get('X-Telegram-Bot-Api-Secret-Token')
	return secret === env.TELEGRAM_WEBHOOK_SECRET
}

function parseTelegramUpdate(body: unknown): IncomingMessage | null {
	const update = body as Record<string, unknown>
	const msg = (update.message ?? update.edited_message) as
		| Record<string, unknown>
		| undefined
	if (!msg) return null

	const from = msg.from as Record<string, unknown> | undefined
	const chat = msg.chat as Record<string, unknown>

	const userId = String((from?.id as string | number | undefined) ?? 'unknown')
	const chatId = String(chat.id as string | number)
	const text =
		(msg.text as string | undefined) ??
		(msg.caption as string | undefined) ??
		''
	const msgId = String((msg.message_id as string | number | undefined) ?? '')

	if (!text.trim()) return null

	return {
		platform: 'telegram',
		userId,
		chatId,
		text,
		messageId: msgId,
		displayName: (from?.first_name as string | undefined) ?? '',
		timestamp: Date.now(),
		raw: body,
	}
}

// ─── Discord helpers ─────────────────────────────────────────────────────────

function hexToUint8(hex: string): Uint8Array {
	const arr = new Uint8Array(hex.length / 2)
	for (let i = 0; i < arr.length; i++) {
		arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
	}
	return arr
}

async function verifyDiscordRequest(
	publicKey: string,
	signature: string,
	timestamp: string,
	body: string,
): Promise<boolean> {
	try {
		const encoder = new TextEncoder()
		const keyBytes = hexToUint8(publicKey)
		const sigBytes = hexToUint8(signature)
		const msgBytes = encoder.encode(timestamp + body)

		const key = await crypto.subtle.importKey(
			'raw',
			keyBytes,
			{name: 'Ed25519'},
			false,
			['verify'],
		)
		return crypto.subtle.verify({name: 'Ed25519'}, key, sigBytes, msgBytes)
	} catch {
		return false
	}
}

interface DiscordCommandOption {
	name?: string
	value?: string | number | boolean
	options?: DiscordCommandOption[]
}

const DISCORD_BUDDY_COMMANDS = new Set([
	'budget',
	'forget',
	'help',
	'link',
	'memory',
	'ping',
	'quality',
	'remember',
	'remind',
	'search',
	'stats',
	'timezone',
	'use',
])

function collectDiscordCommandArgs(
	options: DiscordCommandOption[] | undefined,
): string[] {
	if (!options) return []

	const parts: string[] = []
	for (const option of options) {
		if (option.value !== undefined) {
			parts.push(String(option.value))
			continue
		}

		if (option.name && option.options?.length) {
			parts.push(option.name)
		}
		parts.push(...collectDiscordCommandArgs(option.options))
	}

	return parts.map(part => part.trim()).filter(Boolean)
}

function buildDiscordIncomingText(body: Record<string, unknown>): string {
	const data = body.data as
		| {name?: string; options?: DiscordCommandOption[]}
		| undefined
	const commandName = typeof data?.name === 'string' ? data.name.trim() : ''
	if (!commandName) {
		return String((body.content as string | undefined) ?? '').trim()
	}

	const args = collectDiscordCommandArgs(data?.options)
	if (DISCORD_BUDDY_COMMANDS.has(commandName.toLowerCase())) {
		return `/${commandName}${args.length > 0 ? ` ${args.join(' ')}` : ''}`
	}

	return args.join(' ').trim()
}

// ─── Slack helpers ───────────────────────────────────────────────────────────

async function verifySlackRequest(
	signingSecret: string,
	slackSig: string,
	timestamp: string,
	body: string,
): Promise<boolean> {
	try {
		if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false

		const encoder = new TextEncoder()
		const baseStr = `v0:${timestamp}:${body}`
		const key = await crypto.subtle.importKey(
			'raw',
			encoder.encode(signingSecret),
			{name: 'HMAC', hash: 'SHA-256'},
			false,
			['sign'],
		)
		const sigBuf = await crypto.subtle.sign(
			'HMAC',
			key,
			encoder.encode(baseStr),
		)
		const computed =
			'v0=' +
			Array.from(new Uint8Array(sigBuf))
				.map(b => b.toString(16).padStart(2, '0'))
				.join('')
		return computed === slackSig
	} catch {
		return false
	}
}

// ─── Helper: dispatch IncomingMessage to the agent DO ────────────────────────

function dispatchToAgent(
	incoming: IncomingMessage,
	env: Env,
	ctx: ExecutionContext,
): void {
	const instanceName = `${incoming.platform}:${incoming.userId}`
	const id = env.BUDDY_AGENT.idFromName(instanceName)
	const stub = env.BUDDY_AGENT.get(id)

	const doReq = new Request('https://buddy-internal/message', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'x-partykit-room': instanceName,
		},
		body: JSON.stringify(incoming),
	})

	ctx.waitUntil(stub.fetch(doReq))
}

function isCliAgentPath(pathname: string): boolean {
	return /^\/agents\/(?:BuddyAgent|buddy-agent)\/cli:/.test(pathname)
}

function getCliAgentInstanceName(pathname: string): string | null {
	for (const prefix of ['/agents/BuddyAgent/', '/agents/buddy-agent/']) {
		if (!pathname.startsWith(prefix)) continue

		const instanceName = pathname.slice(prefix.length)
		return instanceName.startsWith('cli:') ? instanceName : null
	}

	return null
}

function authorizeCliAgentRequest(request: Request, env: Env): Response | void {
	const url = new URL(request.url)
	if (!isCliAgentPath(url.pathname) || !env.CLI_SECRET) return

	const secret =
		request.headers.get('x-cli-secret') ?? url.searchParams.get('secret')
	if (!secret || secret !== env.CLI_SECRET) {
		return new Response('Unauthorized', {status: 401})
	}
}

// ─── Worker export ────────────────────────────────────────────────────────────

export default {
	async fetch(
		request: Request,
		env: Env,
		ctx: ExecutionContext,
	): Promise<Response> {
		const url = new URL(request.url)

		// Health check
		if (url.pathname === '/health') {
			return new Response(JSON.stringify({status: 'ok', ts: Date.now()}), {
				headers: {'Content-Type': 'application/json'},
			})
		}

		// ── Telegram webhook ────────────────────────────────────────────────────
		if (url.pathname === '/webhook/telegram' && request.method === 'POST') {
			if (!verifyTelegramSecret(request, env)) {
				return new Response('Unauthorized', {status: 401})
			}

			let body: unknown
			try {
				body = await request.json()
			} catch {
				return new Response('Bad Request', {status: 400})
			}

			const incoming = parseTelegramUpdate(body)
			if (!incoming) {
				// Telegram sends update types we don't handle (e.g. channel_post, callback_query).
				return new Response('ok')
			}

			// Dispatch to a per-user BuddyAgent Durable Object.
			dispatchToAgent(incoming, env, ctx)

			return new Response('ok')
		}

		// ── Discord webhook ─────────────────────────────────────────────────────
		if (url.pathname === '/webhook/discord' && request.method === 'POST') {
			const sig = request.headers.get('X-Signature-Ed25519') ?? ''
			const timestamp = request.headers.get('X-Signature-Timestamp') ?? ''
			const rawBody = await request.text()

			const valid = await verifyDiscordRequest(
				env.DISCORD_PUBLIC_KEY ?? '',
				sig,
				timestamp,
				rawBody,
			)
			if (!valid) return new Response('Invalid signature', {status: 401})

			const body = JSON.parse(rawBody) as Record<string, unknown>

			// Discord PING — must return {type:1} immediately
			if (body.type === 1) {
				return new Response(JSON.stringify({type: 1}), {
					headers: {'Content-Type': 'application/json'},
				})
			}

			const text = buildDiscordIncomingText(body)

			if (!text) {
				return new Response(
					JSON.stringify({
						type: 4,
						data: {content: 'Please provide a message.'},
					}),
					{
						headers: {'Content-Type': 'application/json'},
					},
				)
			}

			const interaction = body as {
				id?: string
				guild_id?: string
				channel_id?: string
				token?: string
				application_id?: string
				member?: {user?: {id?: string; username?: string}}
				user?: {id?: string; username?: string}
			}
			const userObj = interaction.member?.user ?? interaction.user ?? {}
			const userId = String(userObj.id ?? 'unknown')

			const incoming: IncomingMessage = {
				platform: 'discord',
				userId,
				chatId: String(interaction.channel_id ?? interaction.guild_id ?? 'dm'),
				text,
				messageId: String(interaction.id ?? ''),
				displayName: String(userObj.username ?? ''),
				timestamp: Date.now(),
				meta: {
					discordToken: String(interaction.token ?? ''),
					discordAppId: String(interaction.application_id ?? ''),
				},
				raw: body,
			}

			// Acknowledge immediately with deferred message response (type 5)
			dispatchToAgent(incoming, env, ctx)

			return new Response(JSON.stringify({type: 5}), {
				headers: {'Content-Type': 'application/json'},
			})
		}

		// ── Slack webhook ───────────────────────────────────────────────────────
		if (url.pathname === '/webhook/slack' && request.method === 'POST') {
			const slackSig = request.headers.get('X-Slack-Signature') ?? ''
			const timestamp = request.headers.get('X-Slack-Request-Timestamp') ?? ''
			const rawBody = await request.text()

			const valid = await verifySlackRequest(
				env.SLACK_SIGNING_SECRET ?? '',
				slackSig,
				timestamp,
				rawBody,
			)
			if (!valid) return new Response('Invalid signature', {status: 401})

			// Parse JSON or url-encoded (slash commands)
			let body: Record<string, unknown>
			try {
				body = JSON.parse(rawBody) as Record<string, unknown>
			} catch {
				body = Object.fromEntries(new URLSearchParams(rawBody))
			}

			// Slack URL verification challenge
			if (body.type === 'url_verification') {
				return new Response(JSON.stringify({challenge: body.challenge}), {
					headers: {'Content-Type': 'application/json'},
				})
			}

			const event = body.event as Record<string, unknown> | undefined
			const text = String(
				(body.text as string | undefined) ??
					(event?.text as string | undefined) ??
					'',
			).trim()
			if (!text) return new Response('ok')

			const userId = String(
				(body.user_id as string | undefined) ??
					(event?.user as string | undefined) ??
					'unknown',
			)
			const channelId = String(
				(body.channel_id as string | undefined) ??
					(event?.channel as string | undefined) ??
					'unknown',
			)

			const incoming: IncomingMessage = {
				platform: 'slack',
				userId,
				chatId: channelId,
				text,
				messageId:
					(body.trigger_id as string | undefined) ??
					(event?.ts as string | undefined) ??
					'',
				displayName: (body.user_name as string | undefined) ?? '',
				timestamp: Date.now(),
				meta: {responseUrl: (body.response_url as string | undefined) ?? ''},
				raw: body,
			}

			// Slack requires immediate 200 response; process async
			dispatchToAgent(incoming, env, ctx)
			return new Response('ok')
		}

		// ── WhatsApp webhook — DISABLED ────────────────────────────────────────
		// Baileys (WhatsApp Web, QR login) requires persistent Node.js — incompatible with
		// Cloudflare Workers. Meta Cloud API requires a WhatsApp Business Account.
		// Re-enable when a compatible integration is available.
		//
		// if (url.pathname === "/webhook/whatsapp" && request.method === "GET") { ... }
		// if (url.pathname === "/webhook/whatsapp" && request.method === "POST") { ... }

		const cliInstanceName = getCliAgentInstanceName(url.pathname)
		if (cliInstanceName) {
			const authResponse = authorizeCliAgentRequest(request, env)
			if (authResponse) return authResponse

			const agent = await getAgentByName(env.BUDDY_AGENT, cliInstanceName)
			return agent.fetch(request)
		}

		return new Response('Not Found', {status: 404})
	},

	// ── Cron handler ───────────────────────────────────────────────────────────

	// eslint-disable-next-line @typescript-eslint/require-await
	async scheduled(
		controller: ScheduledController,
		env: Env,
		ctx: ExecutionContext,
	): Promise<void> {
		ctx.waitUntil(handleCron(controller.cron, env))
	},
} satisfies ExportedHandler<Env>

// ─── Cron dispatcher ──────────────────────────────────────────────────────────

async function handleCron(cron: string, env: Env): Promise<void> {
	const adminChatId = env.TELEGRAM_CHAT_ID
	if (!adminChatId) return

	const instanceName = `telegram:${adminChatId}`
	const id = env.BUDDY_AGENT.idFromName(instanceName)
	const stub = env.BUDDY_AGENT.get(id)

	let method: string
	if (cron === '0 7 * * *') method = 'morningBriefing'
	else if (cron === '0 18 * * *') method = 'eveningWrapUp'
	else method = 'reminderCheck'

	const cronReq = new Request('https://buddy-internal/cron', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'X-Buddy-Cron': method,
			'x-partykit-room': instanceName,
		},
		body: JSON.stringify({chatId: adminChatId}),
	})

	await stub.fetch(cronReq)
}
