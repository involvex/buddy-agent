import type * as Notifications from 'expo-notifications'

export type PushOpenPayload = {
	kind: string
	id?: string
	title: string
	body: string
}

type Listener = (payload: PushOpenPayload) => void

const listeners = new Set<Listener>()
let pending: PushOpenPayload | null = null

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object'
		? (value as Record<string, unknown>)
		: {}
}

export function pushOpenFromResponse(
	response: Notifications.NotificationResponse,
): PushOpenPayload | null {
	const content = response.notification.request.content
	const data = asRecord(content.data)
	const kindRaw = data.kind
	const kind =
		typeof kindRaw === 'string' && kindRaw.trim() ? kindRaw.trim() : 'alert'
	const idRaw = data.id
	const id =
		typeof idRaw === 'string' && idRaw.trim() ? idRaw.trim() : undefined
	const title = (content.title ?? 'Buddy').trim() || 'Buddy'
	const body = (content.body ?? '').trim()
	if (!body && !id) return null
	return {kind, id, title, body}
}

export function formatPushOpenMessage(payload: PushOpenPayload): string {
	const prefix =
		payload.kind === 'reminder'
			? '⏰ Reminder: '
			: payload.kind === 'morning'
				? '☀️ '
				: payload.kind === 'evening'
					? '🌙 '
					: '🔔 '
	const text = payload.body || payload.title
	return `${prefix}${text}`
}

export function publishPushOpen(payload: PushOpenPayload): void {
	pending = payload
	for (const listener of listeners) listener(payload)
}

export function consumePendingPushOpen(): PushOpenPayload | null {
	const next = pending
	pending = null
	return next
}

export function subscribePushOpen(listener: Listener): () => void {
	listeners.add(listener)
	if (pending) listener(pending)
	return () => {
		listeners.delete(listener)
	}
}
