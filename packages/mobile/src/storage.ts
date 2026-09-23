import AsyncStorage from '@react-native-async-storage/async-storage'

import type {AgentProfile, AppSettings} from './types'
import {DEFAULT_SETTINGS} from './types'

const KEYS = {
	settings: '@buddy/settings',
	agents: '@buddy/agents',
	activeAgentId: '@buddy/activeAgentId',
} as const

export function cliUserId(agentId: string): string {
	const trimmed = agentId.trim()
	if (trimmed.startsWith('cli:')) return trimmed
	return `cli:${trimmed}`
}

export async function loadSettings(): Promise<AppSettings> {
	try {
		const raw = await AsyncStorage.getItem(KEYS.settings)
		if (!raw) return {...DEFAULT_SETTINGS}
		return {...DEFAULT_SETTINGS, ...(JSON.parse(raw) as AppSettings)}
	} catch {
		return {...DEFAULT_SETTINGS}
	}
}

export async function saveSettings(settings: AppSettings): Promise<void> {
	await AsyncStorage.setItem(KEYS.settings, JSON.stringify(settings))
}

export async function loadAgents(): Promise<AgentProfile[]> {
	try {
		const raw = await AsyncStorage.getItem(KEYS.agents)
		if (!raw) {
			return [{id: 'default', label: 'default'}]
		}
		const parsed = JSON.parse(raw) as AgentProfile[]
		return parsed.length > 0 ? parsed : [{id: 'default', label: 'default'}]
	} catch {
		return [{id: 'default', label: 'default'}]
	}
}

export async function saveAgents(agents: AgentProfile[]): Promise<void> {
	await AsyncStorage.setItem(KEYS.agents, JSON.stringify(agents))
}

export async function loadActiveAgentId(): Promise<string> {
	const id = await AsyncStorage.getItem(KEYS.activeAgentId)
	return id ?? 'default'
}

export async function saveActiveAgentId(id: string): Promise<void> {
	await AsyncStorage.setItem(KEYS.activeAgentId, id)
}
