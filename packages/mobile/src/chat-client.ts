export type ConnectionStatus =
	'connecting' | 'connected' | 'disconnected' | 'error'

export interface ChatMessage {
	id: string
	role: 'user' | 'buddy'
	text: string
	timestamp: number
	pending?: boolean
}

type MessageHandler = (msg: ChatMessage) => void
type StatusHandler = (status: ConnectionStatus) => void

const HTML_TAG_RE = /<[^>]+>/g

function stripHtml(text: string): string {
	return text.replace(HTML_TAG_RE, '')
}

function randomId(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

export class BuddyChatClient {
	private ws: WebSocket | null = null
	private onMessage: MessageHandler
	private onStatus: StatusHandler
	private wsUrl: string
	private secret: string
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null
	private reconnectDelay = 2000
	private closed = false

	constructor(opts: {
		workerUrl: string
		userId: string
		secret: string
		onMessage: MessageHandler
		onStatus: StatusHandler
	}) {
		const base = opts.workerUrl.replace(/^http/, 'ws').replace(/\/$/, '')
		const uid = opts.userId.startsWith('cli:')
			? opts.userId
			: `cli:${opts.userId}`
		this.wsUrl = `${base}/agents/BuddyAgent/${uid}`
		this.secret = opts.secret
		this.onMessage = opts.onMessage
		this.onStatus = opts.onStatus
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

		this.ws.addEventListener('message', event => {
			try {
				const data = JSON.parse(String(event.data)) as {
					type: string
					text?: string
				}
				if (data.type === 'reply' && typeof data.text === 'string') {
					this.onMessage({
						id: randomId(),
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

	disconnect(): void {
		this.closed = true
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer)
			this.reconnectTimer = null
		}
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
