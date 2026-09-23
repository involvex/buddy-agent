import React, {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from 'react'

import {createApiClient} from '../api'
import {
	cliUserId,
	loadActiveAgentId,
	loadAgents,
	loadSettings,
	saveActiveAgentId,
	saveAgents,
	saveSettings,
} from '../storage'
import type {AgentProfile, AppSettings} from '../types'
import {DEFAULT_SETTINGS} from '../types'

interface AppContextValue {
	settings: AppSettings
	updateSettings: (patch: Partial<AppSettings>) => Promise<void>
	agents: AgentProfile[]
	setAgents: (agents: AgentProfile[]) => Promise<void>
	activeAgentId: string
	setActiveAgentId: (id: string) => Promise<void>
	effectiveUserId: string
	api: ReturnType<typeof createApiClient> | null
	ready: boolean
	refreshSettings: () => Promise<void>
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({
	children,
}: {
	children: ReactNode
}): React.JSX.Element {
	const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
	const [agents, setAgentsState] = useState<AgentProfile[]>([
		{id: 'default', label: 'default'},
	])
	const [activeAgentId, setActiveAgentIdState] = useState('default')
	const [ready, setReady] = useState(false)

	const refreshSettings = useCallback(async () => {
		const [s, a, active] = await Promise.all([
			loadSettings(),
			loadAgents(),
			loadActiveAgentId(),
		])
		setSettings(s)
		setAgentsState(a)
		setActiveAgentIdState(active)
	}, [])

	useEffect(() => {
		void refreshSettings().finally(() => setReady(true))
	}, [refreshSettings])

	const effectiveUserId = useMemo(
		() => cliUserId(settings.userId || activeAgentId),
		[settings.userId, activeAgentId],
	)

	const api = useMemo(() => {
		if (!settings.workerUrl || !settings.cliSecret) return null
		return createApiClient({
			workerUrl: settings.workerUrl,
			secret: settings.cliSecret,
		})
	}, [settings.workerUrl, settings.cliSecret])

	const updateSettings = useCallback(
		async (patch: Partial<AppSettings>) => {
			const next = {...settings, ...patch}
			setSettings(next)
			await saveSettings(next)
		},
		[settings],
	)

	const setAgents = useCallback(async (next: AgentProfile[]) => {
		setAgentsState(next)
		await saveAgents(next)
	}, [])

	const setActiveAgentId = useCallback(
		async (id: string) => {
			setActiveAgentIdState(id)
			await saveActiveAgentId(id)
			await updateSettings({userId: id})
		},
		[updateSettings],
	)

	const value = useMemo(
		(): AppContextValue => ({
			settings,
			updateSettings,
			agents,
			setAgents,
			activeAgentId,
			setActiveAgentId,
			effectiveUserId,
			api,
			ready,
			refreshSettings,
		}),
		[
			settings,
			updateSettings,
			agents,
			setAgents,
			activeAgentId,
			setActiveAgentId,
			effectiveUserId,
			api,
			ready,
			refreshSettings,
		],
	)

	return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
	const ctx = useContext(AppContext)
	if (!ctx) throw new Error('useApp must be used within AppProvider')
	return ctx
}
