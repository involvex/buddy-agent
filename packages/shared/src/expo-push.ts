/**
 * Send a notification via the Expo Push API (no FCM server key required).
 * Tokens look like ExponentPushToken[xxxxxxxx].
 */
export async function sendExpoPush(opts: {
	token: string
	title: string
	body: string
	data?: Record<string, unknown>
}): Promise<boolean> {
	const token = opts.token.trim()
	if (!token) return false

	try {
		const res = await fetch('https://exp.host/--/api/v2/push/send', {
			method: 'POST',
			headers: {
				Accept: 'application/json',
				'Accept-Encoding': 'gzip, deflate',
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				to: token,
				sound: 'default',
				title: opts.title,
				body: opts.body,
				data: opts.data ?? {},
				priority: 'high',
				channelId: 'buddy-alerts',
			}),
		})
		if (!res.ok) {
			const err = await res.text().catch(() => res.statusText)
			console.error('Expo push failed', {status: res.status, err})
			return false
		}
		return true
	} catch (err) {
		console.error('Expo push error', String(err))
		return false
	}
}

export async function sendExpoPushMany(
	tokens: string[],
	title: string,
	body: string,
	data?: Record<string, unknown>,
): Promise<number> {
	const unique = [...new Set(tokens.map(t => t.trim()).filter(Boolean))]
	let ok = 0
	// Expo accepts batches up to 100; keep it simple and sequential for small N.
	for (const token of unique) {
		if (await sendExpoPush({token, title, body, data})) ok++
	}
	return ok
}
