import type {
	MemoriesResponse,
	ModelsResponse,
	ProviderId,
	UsageResponse,
} from './types'

export class ApiError extends Error {
	readonly status: number
	readonly url: string

	constructor(message: string, status: number, url = '') {
		super(message)
		this.name = 'ApiError'
		this.status = status
		this.url = url
	}
}

export interface ApiClientOptions {
	workerUrl: string
	secret: string
}

function normalizeBase(workerUrl: string): string {
	return workerUrl.replace(/\/$/, '')
}

async function request<T>(
	baseUrl: string,
	secret: string,
	path: string,
	init?: RequestInit,
): Promise<T> {
	if (!baseUrl.trim()) {
		throw new ApiError('Worker URL is empty — set it in Settings', 0)
	}
	if (!secret.trim()) {
		throw new ApiError(
			'CLI_SECRET is empty — paste the worker secret in Settings',
			0,
		)
	}

	const url = `${normalizeBase(baseUrl)}${path}`
	const headers: Record<string, string> = {
		'Content-Type': 'application/json',
		'x-cli-secret': secret.trim(),
		...(init?.headers as Record<string, string> | undefined),
	}

	let res: Response
	try {
		const controller = new AbortController()
		const timer = setTimeout(() => controller.abort(), 15000)
		res = await fetch(url, {
			...init,
			headers,
			signal: init?.signal ?? controller.signal,
		})
		clearTimeout(timer)
	} catch (err) {
		const reason =
			err instanceof Error && err.name === 'AbortError'
				? 'timeout after 15s'
				: String(err)
		throw new ApiError(`Network error (${reason}) for ${url}`, 0, url)
	}

	const text = await res.text().catch(() => '')
	let body: unknown = null
	if (text) {
		try {
			body = JSON.parse(text) as unknown
		} catch {
			body = text
		}
	}

	if (!res.ok) {
		const errMsg =
			typeof body === 'object' &&
			body !== null &&
			'error' in body &&
			typeof (body as {error: unknown}).error === 'string'
				? (body as {error: string}).error
				: `HTTP ${res.status}`
		const hint =
			res.status === 401
				? ' (secret mismatch)'
				: res.status === 503
					? ' (CLI_SECRET not set on worker)'
					: ''
		throw new ApiError(`${errMsg}${hint}`, res.status, url)
	}

	return body as T
}

export function createApiClient(opts: ApiClientOptions) {
	const {workerUrl, secret} = opts

	return {
		getModels(): Promise<ModelsResponse> {
			return request<ModelsResponse>(workerUrl, secret, '/api/models')
		},

		getProviderModels(
			provider: ProviderId,
		): Promise<ModelsResponse['providers'][0]> {
			return request(workerUrl, secret, `/api/models/${provider}`)
		},

		getMemories(userId: string, q?: string): Promise<MemoriesResponse> {
			const params = new URLSearchParams({userId})
			if (q?.trim()) params.set('q', q.trim())
			return request<MemoriesResponse>(
				workerUrl,
				secret,
				`/api/memories?${params.toString()}`,
			)
		},

		createMemory(input: {
			userId: string
			category: string
			key: string
			value: string
		}): Promise<{ok: boolean}> {
			return request(workerUrl, secret, '/api/memories', {
				method: 'POST',
				body: JSON.stringify(input),
			})
		},

		updateMemory(
			id: string,
			input: {userId: string; value?: string; category?: string; key?: string},
		): Promise<{ok: boolean}> {
			return request(
				workerUrl,
				secret,
				`/api/memories/${encodeURIComponent(id)}`,
				{
					method: 'PATCH',
					body: JSON.stringify(input),
				},
			)
		},

		deleteMemory(id: string, userId: string): Promise<{ok: boolean}> {
			const params = new URLSearchParams({userId})
			return request(
				workerUrl,
				secret,
				`/api/memories/${encodeURIComponent(id)}?${params.toString()}`,
				{method: 'DELETE'},
			)
		},

		getUsage(userId: string): Promise<UsageResponse> {
			const params = new URLSearchParams({userId})
			return request<UsageResponse>(
				workerUrl,
				secret,
				`/api/usage?${params.toString()}`,
			)
		},

		registerPushToken(
			userId: string,
			token: string,
			platform = 'expo',
		): Promise<{ok: boolean}> {
			return request(workerUrl, secret, '/api/push-token', {
				method: 'PUT',
				body: JSON.stringify({userId, token, platform}),
			})
		},

		unregisterPushToken(userId: string): Promise<{ok: boolean}> {
			const params = new URLSearchParams({userId})
			return request(
				workerUrl,
				secret,
				`/api/push-token?${params.toString()}`,
				{method: 'DELETE'},
			)
		},
	}
}
