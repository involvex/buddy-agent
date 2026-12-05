import AsyncStorage from '@react-native-async-storage/async-storage'

import type {ChatMessage} from './chat-client'

const THREADS_KEY = '@buddy/chat-threads'
const ACTIVE_THREAD_KEY = '@buddy/active-thread-id'

export interface ChatThread {
	id: string
	title: string
	updatedAt: number
	createdAt: number
	messages: ChatMessage[]
}

function randomId(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

export function titleFromMessages(messages: ChatMessage[]): string {
	const firstUser = messages.find(m => m.role === 'user' && m.text.trim())
	if (!firstUser) return 'New chat'
	const t = firstUser.text.trim().replace(/\s+/g, ' ')
	return t.length > 42 ? `${t.slice(0, 40)}…` : t
}

export async function loadThreads(): Promise<ChatThread[]> {
	try {
		const raw = await AsyncStorage.getItem(THREADS_KEY)
		if (!raw) return []
		const parsed = JSON.parse(raw) as ChatThread[]
		return Array.isArray(parsed)
			? parsed.sort((a, b) => b.updatedAt - a.updatedAt)
			: []
	} catch {
		return []
	}
}

export async function saveThreads(threads: ChatThread[]): Promise<void> {
	await AsyncStorage.setItem(THREADS_KEY, JSON.stringify(threads))
}

export async function loadActiveThreadId(): Promise<string | null> {
	return AsyncStorage.getItem(ACTIVE_THREAD_KEY)
}

export async function saveActiveThreadId(id: string): Promise<void> {
	await AsyncStorage.setItem(ACTIVE_THREAD_KEY, id)
}

export async function upsertThread(thread: ChatThread): Promise<ChatThread[]> {
	const all = await loadThreads()
	const idx = all.findIndex(t => t.id === thread.id)
	const next = [...all]
	if (idx >= 0) next[idx] = thread
	else next.unshift(thread)
	next.sort((a, b) => b.updatedAt - a.updatedAt)
	await saveThreads(next)
	return next
}

export async function deleteThread(id: string): Promise<ChatThread[]> {
	const next = (await loadThreads()).filter(t => t.id !== id)
	await saveThreads(next)
	return next
}

export function createEmptyThread(): ChatThread {
	const now = Date.now()
	return {
		id: randomId(),
		title: 'New chat',
		createdAt: now,
		updatedAt: now,
		messages: [],
	}
}
