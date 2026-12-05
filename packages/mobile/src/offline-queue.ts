import AsyncStorage from '@react-native-async-storage/async-storage'

const QUEUE_KEY = '@buddy/offline-queue'
/** Drop items after this many failed flush attempts. */
export const MAX_OFFLINE_ATTEMPTS = 5

export interface QueuedOutbound {
	id: string
	text: string
	userId: string
	createdAt: number
	attempts: number
}

function randomId(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

export async function loadOfflineQueue(): Promise<QueuedOutbound[]> {
	try {
		const raw = await AsyncStorage.getItem(QUEUE_KEY)
		if (!raw) return []
		const parsed = JSON.parse(raw) as QueuedOutbound[]
		return Array.isArray(parsed) ? parsed : []
	} catch {
		return []
	}
}

async function saveQueue(items: QueuedOutbound[]): Promise<void> {
	await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(items))
}

export async function enqueueOffline(
	text: string,
	userId: string,
): Promise<QueuedOutbound> {
	const item: QueuedOutbound = {
		id: randomId(),
		text: text.trim(),
		userId,
		createdAt: Date.now(),
		attempts: 0,
	}
	const all = await loadOfflineQueue()
	all.push(item)
	await saveQueue(all)
	return item
}

export async function removeOffline(id: string): Promise<void> {
	const next = (await loadOfflineQueue()).filter(i => i.id !== id)
	await saveQueue(next)
}

export async function bumpOfflineAttempt(id: string): Promise<void> {
	const all = await loadOfflineQueue()
	const next = all
		.map(i => (i.id === id ? {...i, attempts: i.attempts + 1} : i))
		.filter(i => i.attempts < MAX_OFFLINE_ATTEMPTS)
	await saveQueue(next)
}

/** Remove items that exhausted retries. Returns remaining queue. */
export async function pruneFailedOffline(): Promise<QueuedOutbound[]> {
	const next = (await loadOfflineQueue()).filter(
		i => i.attempts < MAX_OFFLINE_ATTEMPTS,
	)
	await saveQueue(next)
	return next
}
