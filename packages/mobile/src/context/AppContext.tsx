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
import {autoWireSettings, type WireResult} from '../worker-wire'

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
	wire: WireResult | null
	refreshSettings: () => Promise<void>
	rewireWorker: (override?: AppSettings) => Promise<WireResult>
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
	const [wire, setWire] = useState<WireResult | null>(null)

	const applyWire = useCallback(
		async (base: AppSettings): Promise<WireResult> => {
			const {settings: wired, wire: result} = await autoWireSettings(base)
			setSettings(wired)
			setWire(result)
			const changed =
				wired.workerUrl !== base.workerUrl || wired.cliSecret !== base.cliSecret
			if (changed) {
				await saveSettings(wired)
			}
			return result
		},
		[],
	)

	const refreshSettings = useCallback(async () => {
		const [s, a, active] = await Promise.all([
			loadSettings(),
			loadAgents(),
			loadActiveAgentId(),
		])
		setAgentsState(a)
		setActiveAgentIdState(active)
		await applyWire(s)
	}, [applyWire])

	const rewireWorker = useCallback(
		async (override?: AppSettings) => {
			return applyWire(override ?? settings)
		},
		[applyWire, settings],
	)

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
			const agent = agents.find(a => a.id === id)
			const patch: Partial<AppSettings> = {userId: id}
			if (agent?.defaultModel) {
				patch.selectedProvider = agent.defaultModel.provider
				patch.selectedModel = agent.defaultModel.model
				patch.modelMode = agent.defaultModel.modelMode
			}
			await updateSettings(patch)
		},
		[agents, updateSettings],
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
			wire,
			refreshSettings,
			rewireWorker,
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
			wire,
			refreshSettings,
			rewireWorker,
		],
	)

	return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
	const ctx = useContext(AppContext)
	if (!ctx) throw new Error('useApp must be used within AppProvider')
	return ctx
}
