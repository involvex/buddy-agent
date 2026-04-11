/** Wait for `ms` milliseconds. */
export function sleep(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms))
}

/** Generate a random ID with an optional prefix. */
export function generateId(prefix = ''): string {
	const rand = Math.random().toString(36).slice(2, 11)
	const ts = Date.now().toString(36)
	return prefix ? `${prefix}_${ts}${rand}` : `${ts}${rand}`
}

/** Rough token count estimate (1 token ≈ 4 chars). */
export function estimateTokens(text: string): number {
	return Math.ceil(text.length / 4)
}

/** Truncate text to roughly `maxTokens` tokens. */
export function truncateToTokens(text: string, maxTokens: number): string {
	const maxChars = maxTokens * 4
	if (text.length <= maxChars) return text
	return text.slice(0, maxChars) + '…'
}

/**
 * Strip HTML tags not supported by the Telegram Bot API.
 * Telegram only allows: b, i, u, s, code, pre, a, tg-spoiler, blockquote.
 * Any other tag causes a 400 parse error.
 */
const TELEGRAM_SAFE_TAGS = new Set([
	'b',
	'i',
	'u',
	's',
	'code',
	'pre',
	'a',
	'tg-spoiler',
	'blockquote',
])
export function sanitizeTelegramHtml(text: string): string {
	return text.replace(
		/<\/?([a-zA-Z][a-zA-Z0-9-]*)[^>]*>/g,
		(match, tag: string) =>
			TELEGRAM_SAFE_TAGS.has(tag.toLowerCase()) ? match : '',
	)
}

/** Sanitise user input — strip control characters, limit length. */
export function sanitiseInput(text: string, maxLen = 8000): string {
	return text
		.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
		.slice(0, maxLen)
		.trim()
}

/** Parse a simple cost string like "€47" → 47 */
export function parseCurrency(text: string): number | null {
	const m = /[\d.,]+/.exec(text)
	if (!m) return null
	return parseFloat(m[0].replace(',', '.'))
}

/** Format bytes to a human-readable string. */
export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
	return `${(bytes / 1024 ** 2).toFixed(1)} MB`
}

/** Retry an async operation with exponential backoff. */
export async function withRetry<T>(
	fn: () => Promise<T>,
	opts: {maxAttempts?: number; baseDelayMs?: number; label?: string} = {},
): Promise<T> {
	const {maxAttempts = 3, baseDelayMs = 1000} = opts
	let lastErr: unknown
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			return await fn()
		} catch (err) {
			lastErr = err
			if (attempt < maxAttempts) {
				await sleep(baseDelayMs * 2 ** (attempt - 1))
			}
		}
	}
	throw lastErr
}
