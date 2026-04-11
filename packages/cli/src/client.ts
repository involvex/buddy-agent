import {readFileSync, writeFileSync, existsSync, mkdirSync} from 'fs'
import {homedir} from 'os'
import {join} from 'path'

export type ConnectionStatus =
	| 'connecting'
	| 'connected'
	| 'disconnected'
	| 'error'

export type TelegramSyncStatus = 'idle' | 'syncing' | 'error'

export interface ChatMessage {
	id: string
	role: 'user' | 'buddy'
	text: string
	timestamp: number
	source?: 'websocket' | 'telegram'
	telegramMessageId?: number
	pending?: boolean
}

export interface TelegramMessage {
	message_id: number
	chat: {id: number}
	text?: string
	date: number
	from?: {id: number; first_name?: string; username?: string}
}

interface TelegramUpdate {
	update_id: number
	message?: TelegramMessage
}

interface TelegramSyncState {
	latestProcessedMessageId: number
	lastSyncTimestamp: number
}

interface PersistentSyncState {
	chatIds: Record<string, TelegramSyncState>
}

const TELEGRAM_API_BASE = 'https://api.telegram.org/bot'

function getSyncStatePath(): string {
	return join(homedir(), '.buddy-agent', 'telegram-sync.json')
}

function loadSyncState(): PersistentSyncState {
	const path = getSyncStatePath()
	if (!existsSync(path)) return {chatIds: {}}
	try {
		return JSON.parse(readFileSync(path, 'utf-8')) as PersistentSyncState
	} catch {
		return {chatIds: {}}
	}
}

function saveSyncState(state: PersistentSyncState): void {
	const dir = join(homedir(), '.buddy-agent')
	const path = getSyncStatePath()
	if (!existsSync(dir)) {
		mkdirSync(dir, {recursive: true})
	}
	writeFileSync(path, JSON.stringify(state, null, 2))
}

function getTelegramChatId(workspaceId?: string): string | null {
	const envKey = workspaceId
		? `TELEGRAM_CHAT_ID_${workspaceId.toUpperCase()}`
		: 'TELEGRAM_CHAT_ID'
	return process.env[envKey] ?? process.env.TELEGRAM_CHAT_ID ?? null
}

function getTelegramBotToken(): string | null {
	return process.env.TELEGRAM_BOT_TOKEN ?? null
}

type MessageHandler = (msg: ChatMessage) => void
type StatusHandler = (status: ConnectionStatus) => void
export type {MessageHandler, StatusHandler}

const HTML_TAG_RE = /<[^>]+>/g

function stripHtml(text: string): string {
	return text.replace(HTML_TAG_RE, '')
}

export class BuddyClient {
	private ws: WebSocket | null = null
	private onMessage: MessageHandler
	private onStatus: StatusHandler
	private onTelegramMessage: ((msg: TelegramMessage) => void) | null = null
	private onTelegramStatus: ((status: TelegramSyncStatus) => void) | null = null
	private wsUrl: string
	private secret: string
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null
	private reconnectDelay = 2000
	private closed = false

	private telegramPollTimer: ReturnType<typeof setTimeout> | null = null
	private telegramChatId: string | null = null
	private telegramBackoff = 1000
	private telegramMaxBackoff = 30000
	private currentWorkspace: string | null = null

	constructor(opts: {
		workerUrl: string
		userId: string
		secret: string
		onMessage: MessageHandler
		onStatus: StatusHandler
	}) {
		const base = opts.workerUrl.replace(/^http/, 'ws')
		this.wsUrl = `${base}/agents/BuddyAgent/cli:${opts.userId}`
		this.secret = opts.secret
		this.onMessage = opts.onMessage
		this.onStatus = opts.onStatus
	}

	initTelegramSync(
		chatId: string,
		onMessage: (message: TelegramMessage) => void,
		onStatus: (status: TelegramSyncStatus) => void,
	): void {
		this.telegramChatId = chatId
		this.onTelegramMessage = onMessage
		this.onTelegramStatus = onStatus
		this.startTelegramPolling()
	}

	private startTelegramPolling(): void {
		if (!this.telegramChatId || !this.onTelegramStatus) return

		const botToken = getTelegramBotToken()
		if (!botToken) {
			this.onTelegramStatus('error')
			return
		}

		this.onTelegramStatus('syncing')

		const state = loadSyncState()
		const chatState = state.chatIds[this.telegramChatId] ?? {
			latestProcessedMessageId: 0,
			lastSyncTimestamp: 0,
		}
		const offset = chatState.latestProcessedMessageId + 1

		fetch(
			`${TELEGRAM_API_BASE}${botToken}/getUpdates?offset=${offset}&timeout=5`,
		)
			.then(
				res => res.json() as Promise<{ok: boolean; result: TelegramUpdate[]}>,
			)
			.then(data => {
				if (!data.ok) {
					this.handleTelegramError('API error')
					return
				}

				const messages = data.result
					.map(u => u.message)
					.filter(
						(m): m is TelegramMessage =>
							m?.chat.id.toString() === this.telegramChatId,
					)

				let newLatestId = chatState.latestProcessedMessageId
				for (const msg of messages) {
					if (msg.message_id > newLatestId) {
						newLatestId = msg.message_id
					}
					if (this.onTelegramMessage) {
						this.onTelegramMessage(msg)
					}
				}

				if (newLatestId > chatState.latestProcessedMessageId) {
					const newState = loadSyncState()
					const chatId = this.telegramChatId
					if (chatId) {
						newState.chatIds[chatId] = {
							latestProcessedMessageId: newLatestId,
							lastSyncTimestamp: Date.now(),
						}
					}
					saveSyncState(newState)
				}

				this.telegramBackoff = 1000
			})
			.catch(() => {
				this.handleTelegramError('Network error')
			})
			.finally(() => {
				if (!this.closed) {
					if (this.onTelegramStatus) {
						this.onTelegramStatus('idle')
					}
					this.telegramPollTimer = setTimeout(
						() => this.startTelegramPolling(),
						Math.min(this.telegramBackoff, this.telegramMaxBackoff),
					)
				}
			})
	}

	private handleTelegramError(_reason: string): void {
		this.telegramBackoff = Math.min(
			this.telegramBackoff * 2,
			this.telegramMaxBackoff,
		)
		if (this.onTelegramStatus) {
			this.onTelegramStatus('error')
		}
	}

	async sendTelegramMessage(
		chatId: string,
		text: string,
	): Promise<TelegramMessage> {
		const botToken = getTelegramBotToken()
		if (!botToken) {
			throw new Error('TELEGRAM_BOT_TOKEN not configured')
		}

		const res = await fetch(`${TELEGRAM_API_BASE}${botToken}/sendMessage`, {
			method: 'POST',
			headers: {'Content-Type': 'application/json'},
			body: JSON.stringify({
				chat_id: chatId,
				text: text,
			}),
		})

		if (!res.ok) {
			const err = await res.text().catch(() => res.statusText)
			throw new Error(`Telegram API error: ${res.status} ${err}`)
		}

		const data = (await res.json()) as {ok: boolean; result: TelegramMessage}
		if (!data.ok) {
			throw new Error('Telegram API returned error')
		}

		return data.result
	}

	stopTelegramSync(): void {
		if (this.telegramPollTimer) {
			clearTimeout(this.telegramPollTimer)
			this.telegramPollTimer = null
		}
		this.telegramChatId = null
		this.onTelegramMessage = null
		this.onTelegramStatus = null
		this.telegramBackoff = 1000
	}

	bootTelegram(workspaceId?: string): {synced: number; pending: number} {
		const chatId = workspaceId
			? getTelegramChatId(workspaceId)
			: getTelegramChatId()
		if (!chatId) {
			throw new Error(
				workspaceId
					? `TELEGRAM_CHAT_ID_${workspaceId.toUpperCase()} not configured`
					: 'TELEGRAM_CHAT_ID not configured',
			)
		}

		const botToken = getTelegramBotToken()
		if (!botToken) {
			throw new Error('TELEGRAM_BOT_TOKEN not configured')
		}

		return {synced: 0, pending: 0}
	}

	connect(): void {
		this.closed = false
		this.onStatus('connecting')
		try {
			const url = new URL(this.wsUrl)
			if (this.secret) url.searchParams.set('secret', this.secret)
			this.ws = new WebSocket(url.toString())
		} catch {
			this.onStatus('error')
			this.scheduleReconnect()
			return
		}

		this.ws.addEventListener('open', () => {
			this.reconnectDelay = 2000
			this.onStatus('connected')
		})

		this.ws.addEventListener('message', (event: MessageEvent) => {
			try {
				const data = JSON.parse(event.data as string) as {
					type: string
					text?: string
				}
				if (data.type === 'reply' && typeof data.text === 'string') {
					this.onMessage({
						id: crypto.randomUUID(),
						role: 'buddy',
						text: stripHtml(data.text),
						timestamp: Date.now(),
					})
				}
			} catch {
				// ignore malformed messages
			}
		})

		this.ws.addEventListener('close', () => {
			if (!this.closed) {
				this.onStatus('disconnected')
				this.scheduleReconnect()
			}
		})

		this.ws.addEventListener('error', () => {
			this.onStatus('error')
		})
	}

	send(text: string): void {
		if (this.ws?.readyState === WebSocket.OPEN) {
			this.ws.send(
				JSON.stringify({type: 'message', text, timestamp: Date.now()}),
			)
		}
	}

	async sendReplyToTelegram(text: string): Promise<void> {
		const chatId = process.env.TELEGRAM_CHAT_ID
		if (!chatId) return
		await this.sendTelegramMessage(chatId, text)
	}

	disconnect(): void {
		this.closed = true
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer)
			this.reconnectTimer = null
		}
		this.stopTelegramSync()
		this.ws?.close()
		this.ws = null
	}

	private scheduleReconnect(): void {
		if (this.closed) return
		this.reconnectTimer = setTimeout(() => {
			this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30000)
			this.connect()
		}, this.reconnectDelay)
	}
}
