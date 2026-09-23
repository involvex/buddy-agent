export interface Settings {
	workerUrl: string
	secret: string
	userId: string
}

const KEY = 'buddy-webui-settings'

export function loadSettings(): Settings {
	try {
		const raw = localStorage.getItem(KEY)
		if (raw) return JSON.parse(raw) as Settings
	} catch {
		/* ignore */
	}
	return {
		workerUrl: 'https://buddy-agent.involvex.workers.dev',
		secret: '',
		userId: 'web',
	}
}

export function saveSettings(settings: Settings): void {
	localStorage.setItem(KEY, JSON.stringify(settings))
}

async function api<T>(
	settings: Settings,
	path: string,
	init?: RequestInit,
): Promise<T> {
	const base = settings.workerUrl.replace(/\/$/, '')
	const res = await fetch(`${base}${path}`, {
		...init,
		headers: {
			Accept: 'application/json',
			'Content-Type': 'application/json',
			'x-cli-secret': settings.secret,
			...(init?.headers ?? {}),
		},
	})
	if (!res.ok) {
		const text = await res.text().catch(() => res.statusText)
		throw new Error(`HTTP ${res.status}: ${text}`)
	}
	return (await res.json()) as T
}

export interface DiscoveredModels {
	provider: string
	models: string[]
	source: string
	fetchedAt: number
}

export interface MemoryFact {
	id: string
	user_id: string
	category: string
	key: string
	value: string
	updated_at: number
}

export function fetchModels(settings: Settings) {
	return api<{providers: DiscoveredModels[]}>(settings, '/api/models')
}

export function fetchMemories(settings: Settings, q?: string) {
	const qs = new URLSearchParams({userId: `cli:${settings.userId}`})
	if (q) qs.set('q', q)
	return api<{
		facts: MemoryFact[]
		semantic: {content: string; score: number}[]
	}>(settings, `/api/memories?${qs}`)
}

export function createMemory(
	settings: Settings,
	body: {category: string; key: string; value: string},
) {
	return api(settings, '/api/memories', {
		method: 'POST',
		body: JSON.stringify({...body, userId: `cli:${settings.userId}`}),
	})
}

export function deleteMemory(settings: Settings, id: string) {
	const qs = new URLSearchParams({userId: `cli:${settings.userId}`})
	return api(settings, `/api/memories/${encodeURIComponent(id)}?${qs}`, {
		method: 'DELETE',
	})
}

export function fetchUsage(settings: Settings) {
	const qs = new URLSearchParams({userId: `cli:${settings.userId}`})
	return api<{
		stats: {
			provider: string
			model: string
			tokens_in: number
			tokens_out: number
			request_count: number
			date_bucket: string
		}[]
	}>(settings, `/api/usage?${qs}`)
}

export type ConnectionStatus =
	'connecting' | 'connected' | 'disconnected' | 'error'

export class ChatClient {
	private ws: WebSocket | null = null
	private closed = false
	private reconnectDelay = 2000
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null

	constructor(
		private settings: Settings,
		private onMessage: (text: string) => void,
		private onStatus: (status: ConnectionStatus) => void,
	) {}

	updateSettings(settings: Settings): void {
		this.settings = settings
	}

	connect(): void {
		this.closed = false
		this.onStatus('connecting')
		const base = this.settings.workerUrl
			.replace(/^http/, 'ws')
			.replace(/\/$/, '')
		const url = new URL(`${base}/agents/BuddyAgent/cli:${this.settings.userId}`)
		if (this.settings.secret)
			url.searchParams.set('secret', this.settings.secret)
		try {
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
					type?: string
					text?: string
				}
				if (data.type === 'reply' && typeof data.text === 'string') {
					this.onMessage(data.text.replace(/<[^>]+>/g, ''))
				}
			} catch {
				/* ignore */
			}
		})
		this.ws.addEventListener('close', () => {
			if (!this.closed) {
				this.onStatus('disconnected')
				this.scheduleReconnect()
			}
		})
		this.ws.addEventListener('error', () => this.onStatus('error'))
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
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
		this.ws?.close()
		this.ws = null
	}

	private scheduleReconnect(): void {
		if (this.closed) return
		this.reconnectTimer = setTimeout(() => {
			this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, 15000)
			this.connect()
		}, this.reconnectDelay)
	}
}
