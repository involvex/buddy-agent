import type {BottomTabNavigationProp} from '@react-navigation/bottom-tabs'
import type {RouteProp} from '@react-navigation/native'
import {useFocusEffect, useNavigation, useRoute} from '@react-navigation/native'
import * as ImagePicker from 'expo-image-picker'
import {useIncomingShare} from 'expo-sharing'
import {
	ExpoSpeechRecognitionModule,
	useSpeechRecognitionEvent,
} from 'expo-speech-recognition'
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {
	Alert,
	AppState,
	FlatList,
	KeyboardAvoidingView,
	Linking,
	Modal,
	PermissionsAndroid,
	Platform,
	Pressable,
	ScrollView,
	Share,
	Text,
	View,
} from 'react-native'

import {BuddyChatClient, type ChatMessage} from '../chat-client'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {
	generateLocalReply,
	isLocalLlmAvailable,
	isLocalModelDownloaded,
	isModelLoaded,
	loadLocalModel,
	subscribeModelLoadState,
	type LocalChatTurn,
} from '../local-llm'
import {
	bumpOfflineAttempt,
	enqueueOffline,
	loadOfflineQueue,
	pruneFailedOffline,
	removeOffline,
} from '../offline-queue'
import type {RootTabParamList} from '../navigation/types'
import {syncPushTokenToWorker} from '../push'
import {
	consumePendingPushOpen,
	formatPushOpenMessage,
	subscribePushOpen,
	type PushOpenPayload,
} from '../push-open'
import {bodyStyle, colors, radius, screenStyle, spacing} from '../theme'
import {
	createEmptyThread,
	deleteThread,
	loadActiveThreadId,
	loadThreads,
	saveActiveThreadId,
	titleFromMessages,
	upsertThread,
	type ChatThread,
} from '../threads'
import type {FavoriteModel, ModelMode, ProviderId} from '../types'
import {favoriteKey, pushRecentModel, shouldEscalateToCloud} from '../types'

function randomId(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

function shortModelLabel(
	provider: ProviderId | 'local',
	model: string,
): string {
	if (provider === 'local') return `Local · ${model || 'GGUF'}`
	const short =
		model.length > 28 ? `${model.slice(0, 14)}…${model.slice(-10)}` : model
	return `${provider} · ${short}`
}

function formatTranscript(messages: ChatMessage[]): string {
	return messages
		.map(m => `${m.role === 'user' ? 'You' : 'Buddy'}: ${m.text}`)
		.join('\n\n')
}

/** Match "remember …" / "please remember that …" for worker-brain storage. */
function parseRememberIntent(text: string): string | null {
	const trimmed = text.trim()
	if (!trimmed || trimmed.startsWith('/')) return null
	const m = trimmed.match(/^(?:please\s+)?remember(?:\s+that)?\s+(.+)$/i)
	const fact = m?.[1]?.trim()
	return fact && fact.length >= 2 ? fact.slice(0, 500) : null
}

export function ChatScreen(): React.JSX.Element {
	const {
		settings,
		updateSettings,
		effectiveUserId,
		api,
		agents,
		activeAgentId,
		setAgents,
	} = useApp()
	const navigation =
		useNavigation<BottomTabNavigationProp<RootTabParamList>>()
	const route = useRoute<RouteProp<RootTabParamList, 'Chat'>>()
	const [messages, setMessages] = useState<ChatMessage[]>([])
	const [input, setInput] = useState('')

	const [status, setStatus] = useState<string>('idle')
	const [pickerOpen, setPickerOpen] = useState(false)
	const [pickerSearch, setPickerSearch] = useState('')
	const [localOnDisk, setLocalOnDisk] = useState(false)
	const [localReady, setLocalReady] = useState(isModelLoaded())
	const [listening, setListening] = useState(false)
	const [editTarget, setEditTarget] = useState<ChatMessage | null>(null)
	const [editDraft, setEditDraft] = useState('')
	const [busy, setBusy] = useState(false)
	const [loadingModel, setLoadingModel] = useState(false)
	const [threadId, setThreadId] = useState<string>('')
	const [threads, setThreads] = useState<ChatThread[]>([])
	const [threadsOpen, setThreadsOpen] = useState(false)
	const [queueCount, setQueueCount] = useState(0)
	const clientRef = useRef<BuddyChatClient | null>(null)
	const turnsRef = useRef<LocalChatTurn[]>([])
	const streamMapRef = useRef<Map<string, string>>(new Map())
	const messagesRef = useRef<ChatMessage[]>([])
	const threadIdRef = useRef('')
	const incomingShare = useIncomingShare()

	useEffect(() => {
		messagesRef.current = messages
	}, [messages])

	useEffect(() => {
		threadIdRef.current = threadId
	}, [threadId])

	useEffect(() => {
		void (async () => {
			const list = await loadThreads()
			setThreads(list)
			const activeId = await loadActiveThreadId()
			const active =
				list.find(t => t.id === activeId) ?? list[0] ?? createEmptyThread()
			if (!list.find(t => t.id === active.id)) {
				await upsertThread(active)
				setThreads(await loadThreads())
			}
			setThreadId(active.id)
			await saveActiveThreadId(active.id)
			setMessages(active.messages)
			syncTurns(active.messages)
			setQueueCount((await loadOfflineQueue()).length)
		})()
		// syncTurns is defined later; initial load only
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	useEffect(() => {
		if (!threadId) return
		const timer = setTimeout(() => {
			void (async () => {
				const existing = (await loadThreads()).find(t => t.id === threadId)
				const thread: ChatThread = {
					id: threadId,
					title: titleFromMessages(messages),
					createdAt: existing?.createdAt ?? Date.now(),
					updatedAt: Date.now(),
					messages: messages.filter(m => !m.pending),
				}
				const next = await upsertThread(thread)
				setThreads(next)
				await saveActiveThreadId(threadId)
			})()
		}, 400)
		return () => clearTimeout(timer)
	}, [messages, threadId])

	useEffect(() => {
		const payloads = incomingShare.sharedPayloads
		if (!payloads?.length) return
		const parts: string[] = []
		for (const p of payloads) {
			if (p.shareType === 'text' || p.shareType === 'url') {
				parts.push(p.value)
			} else if (p.shareType === 'image') {
				parts.push(`[Shared image] ${p.value}`)
			} else {
				parts.push(`[Shared ${p.shareType}] ${p.value}`)
			}
		}
		if (parts.length) {
			setInput(prev =>
				prev.trim()
					? `${prev.trim()}\n\n${parts.join('\n')}`
					: parts.join('\n'),
			)
			incomingShare.clearSharedPayloads()
		}
	}, [incomingShare.sharedPayloads])

	useEffect(() => {
		if (api) {
			void syncPushTokenToWorker(api, effectiveUserId)
		}
	}, [api, effectiveUserId])

	useEffect(() => {
		const ingest = (payload: PushOpenPayload): void => {
			const msg: ChatMessage = {
				id: payload.id ?? `push-${payload.kind}-${Date.now()}`,
				role: 'buddy',
				text: formatPushOpenMessage(payload),
				timestamp: Date.now(),
			}
			setMessages(prev => {
				if (prev.some(m => m.id === msg.id)) return prev
				return [...prev, msg]
			})
			consumePendingPushOpen()
		}
		const pending = consumePendingPushOpen()
		if (pending) ingest(pending)
		return subscribePushOpen(ingest)
	}, [])

	useEffect(() => {
		const draft = route.params?.draft?.trim()
		if (!draft) return
		setInput(prev => (prev.trim() ? `${prev.trim()}\n\n${draft}` : draft))
		navigation.setParams({draft: undefined})
	}, [route.params?.draft, navigation])

	const mode = settings.modelMode
	const canSend = input.trim().length > 0 && !busy
	const agentLabel =
		agents.find(a => a.id === activeAgentId)?.label ?? activeAgentId

	const syncTurns = useCallback((msgs: ChatMessage[]) => {
		turnsRef.current = msgs
			.filter(m => !m.pending && m.text.trim().length > 0)
			.map(m => ({
				role: (m.role === 'user' ? 'user' : 'assistant') as
					'user' | 'assistant',
				content: m.text,
			}))
			.slice(-16)
	}, [])

	const activeLabel = useMemo(() => {
		const base = shortModelLabel(
			settings.selectedProvider,
			settings.selectedModel ||
				(settings.selectedProvider === 'local'
					? settings.localModelName || 'GGUF'
					: '(none)'),
		)
		if (mode === 'hybrid') return `Hybrid · ${base}`
		return base
	}, [settings, mode])

	const pickerOptions = useMemo(() => {
		const opts: FavoriteModel[] = []
		const seen = new Set<string>()
		const push = (fav: FavoriteModel) => {
			const key = favoriteKey(fav)
			if (seen.has(key) || !fav.model.trim()) return
			seen.add(key)
			opts.push(fav)
		}

		push({
			provider: settings.selectedProvider,
			model:
				settings.selectedModel ||
				(settings.selectedProvider === 'local'
					? settings.localModelName || 'local-gguf'
					: ''),
		})
		for (const fav of settings.recentModels ?? []) push(fav)
		for (const fav of settings.favoriteModels ?? []) push(fav)
		if (localOnDisk) {
			push({
				provider: 'local',
				model: settings.localModelName || 'local-gguf',
			})
		}
		return opts
	}, [settings, localOnDisk])

	const filteredPickerOptions = useMemo(() => {
		const q = pickerSearch.trim().toLowerCase()
		if (!q) return pickerOptions
		return pickerOptions.filter(
			o =>
				o.model.toLowerCase().includes(q) ||
				o.provider.toLowerCase().includes(q),
		)
	}, [pickerOptions, pickerSearch])

	const refreshLocalDisk = useCallback(() => {
		void isLocalModelDownloaded(settings.localModelUri || undefined).then(
			setLocalOnDisk,
		)
	}, [settings.localModelUri])

	const refreshStatus = useCallback(() => {
		if (mode === 'local') {
			setStatus(localReady ? 'local · ready' : 'local · load model first')
			return
		}
		if (mode === 'hybrid') {
			setStatus(
				localReady
					? 'hybrid · local+cloud'
					: 'hybrid · cloud only (load local optional)',
			)
		}
	}, [mode, localReady])

	useEffect(() => {
		return subscribeModelLoadState(loaded => {
			setLocalReady(loaded)
		})
	}, [])

	useFocusEffect(
		useCallback(() => {
			refreshLocalDisk()
			refreshStatus()
		}, [refreshLocalDisk, refreshStatus]),
	)

	useEffect(() => {
		refreshStatus()
	}, [refreshStatus])

	useSpeechRecognitionEvent('result', event => {
		const transcript = event.results[0]?.transcript?.trim()
		if (transcript) setInput(transcript)
	})
	useSpeechRecognitionEvent('end', () => setListening(false))
	useSpeechRecognitionEvent('error', () => setListening(false))

	useEffect(() => {
		const wantCloudSocket = mode === 'cloud' || mode === 'hybrid'
		if (!wantCloudSocket) {
			clientRef.current?.disconnect()
			clientRef.current = null
			refreshStatus()
			return
		}

		if (!settings.workerUrl || !settings.cliSecret) {
			setStatus('configure settings')
			return
		}

		const client = new BuddyChatClient({
			workerUrl: settings.workerUrl,
			userId: effectiveUserId,
			secret: settings.cliSecret,
			onMessage: msg => {
				setMessages(prev => [...prev, msg])
			},
			onDelta: (id, text, done) => {
				streamMapRef.current.set(id, text)
				setMessages(prev => {
					const idx = prev.findIndex(m => m.id === id)
					if (idx === -1) {
						return [
							...prev,
							{
								id,
								role: 'buddy',
								text: text || '…',
								timestamp: Date.now(),
								pending: !done,
								streaming: !done,
							},
						]
					}
					const next = [...prev]
					next[idx] = {
						...next[idx]!,
						text: text || next[idx]!.text,
						pending: !done,
						streaming: !done,
					}
					return next
				})
				if (done) streamMapRef.current.delete(id)
			},
			onStatus: s => {
				if (mode === 'cloud') setStatus(s)
				else if (mode === 'hybrid') {
					setStatus(
						localReady ? `hybrid · ws ${s}` : `hybrid · cloud ${s} (no local)`,
					)
				}
				if (s === 'connected') {
					void (async () => {
						const c = clientRef.current
						if (!c?.isOpen()) return
						const queue = await pruneFailedOffline()
						for (const item of queue) {
							if (c.send(item.text)) await removeOffline(item.id)
							else {
								await bumpOfflineAttempt(item.id)
								break
							}
						}
						setQueueCount((await loadOfflineQueue()).length)
					})()
				}
			},
		})
		clientRef.current = client
		client.connect()

		return () => {
			client.disconnect()
			clientRef.current = null
		}
	}, [
		mode,
		settings.workerUrl,
		settings.cliSecret,
		effectiveUserId,
		localReady,
		refreshStatus,
	])

	const rememberModel = async (
		provider: ProviderId | 'local',
		model: string,
		modelMode: ModelMode,
	) => {
		await updateSettings({
			modelMode,
			selectedProvider: provider,
			selectedModel: model,
			recentModels: pushRecentModel(settings.recentModels ?? [], {
				provider,
				model,
			}),
		})
	}

	const applyModel = async (fav: FavoriteModel) => {
		if (fav.provider === 'local') {
			await rememberModel(
				'local',
				fav.model || settings.localModelName || 'local-gguf',
				mode === 'hybrid' ? 'hybrid' : 'local',
			)
		} else {
			await rememberModel(
				fav.provider,
				fav.model,
				mode === 'hybrid' ? 'hybrid' : 'cloud',
			)
		}
		setPickerOpen(false)
	}

	const clearThread = () => {
		Alert.alert('New chat?', 'Archive this thread and start a fresh one.', [
			{text: 'Cancel', style: 'cancel'},
			{
				text: 'New chat',
				style: 'destructive',
				onPress: () => {
					void (async () => {
						if (threadId && messages.length > 0) {
							await upsertThread({
								id: threadId,
								title: titleFromMessages(messages),
								createdAt:
									threads.find(t => t.id === threadId)?.createdAt ?? Date.now(),
								updatedAt: Date.now(),
								messages: messages.filter(m => !m.pending),
							})
						}
						const fresh = createEmptyThread()
						await upsertThread(fresh)
						await saveActiveThreadId(fresh.id)
						setThreads(await loadThreads())
						setThreadId(fresh.id)
						setMessages([])
						turnsRef.current = []
						streamMapRef.current.clear()
					})()
				},
			},
		])
	}

	const openThread = (t: ChatThread) => {
		setThreadId(t.id)
		void saveActiveThreadId(t.id)
		setMessages(t.messages)
		syncTurns(t.messages)
		setThreadsOpen(false)
	}

	const removeThread = (id: string) => {
		Alert.alert('Delete thread?', 'Removes it from this device only.', [
			{text: 'Cancel', style: 'cancel'},
			{
				text: 'Delete',
				style: 'destructive',
				onPress: () => {
					void (async () => {
						const next = await deleteThread(id)
						setThreads(next)
						if (id === threadId) {
							const fresh = next[0] ?? createEmptyThread()
							if (!next[0]) await upsertThread(fresh)
							setThreadId(fresh.id)
							await saveActiveThreadId(fresh.id)
							setMessages(fresh.messages)
							syncTurns(fresh.messages)
							setThreads(await loadThreads())
						}
					})()
				},
			},
		])
	}

	const attachImage = async () => {
		const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
		if (!perm.granted) {
			Alert.alert('Photos permission required to attach images')
			return
		}
		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ['images'],
			quality: 0.85,
		})
		if (result.canceled || !result.assets?.[0]) return
		const asset = result.assets[0]
		const note = `[Image attached: ${asset.fileName || 'photo'} · ${asset.uri}]`
		setInput(prev => (prev.trim() ? `${prev.trim()}\n${note}` : note))
	}

	const flushOfflineQueue = useCallback(async () => {
		const client = clientRef.current
		if (!client?.isOpen()) return
		const queue = await pruneFailedOffline()
		for (const item of queue) {
			const ok = client.send(item.text)
			if (ok) await removeOffline(item.id)
			else {
				await bumpOfflineAttempt(item.id)
				break
			}
		}
		setQueueCount((await loadOfflineQueue()).length)
	}, [])

	useEffect(() => {
		const sub = AppState.addEventListener('change', state => {
			if (state === 'active') void flushOfflineQueue()
		})
		return () => sub.remove()
	}, [flushOfflineQueue])

	const exportThread = async () => {
		if (messages.length === 0) {
			Alert.alert('Nothing to export')
			return
		}
		try {
			await Share.share({
				title: 'Buddy chat',
				message: formatTranscript(messages),
			})
		} catch (err) {
			Alert.alert('Share failed', String(err))
		}
	}

	const toggleVoice = async () => {
		try {
			if (listening) {
				ExpoSpeechRecognitionModule.stop()
				setListening(false)
				return
			}

			// Android: ensure RECORD_AUDIO system dialog fires before speech APIs.
			if (Platform.OS === 'android') {
				const mic = await PermissionsAndroid.request(
					PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
					{
						title: 'Microphone permission',
						message:
							'Buddy needs the microphone for voice input so it can turn speech into text.',
						buttonPositive: 'Allow',
						buttonNegative: 'Deny',
					},
				)
				if (mic !== PermissionsAndroid.RESULTS.GRANTED) {
					Alert.alert(
						'Microphone blocked',
						'Enable Microphone in Android Settings → Apps → Buddy Mobile → Permissions, then try again.',
						[
							{text: 'Cancel', style: 'cancel'},
							{
								text: 'Open settings',
								onPress: () => void Linking.openSettings(),
							},
						],
					)
					return
				}
			}

			const micPerm =
				await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync()
			if (!micPerm.granted) {
				Alert.alert(
					'Microphone permission required',
					'Allow microphone access for voice input.',
					[
						{text: 'Cancel', style: 'cancel'},
						{
							text: 'Open settings',
							onPress: () => void Linking.openSettings(),
						},
					],
				)
				return
			}

			const speechPerm =
				await ExpoSpeechRecognitionModule.requestSpeechRecognizerPermissionsAsync()
			if (!speechPerm.granted) {
				Alert.alert(
					'Speech recognition permission required',
					'Allow speech recognition so Buddy can transcribe your voice.',
					[
						{text: 'Cancel', style: 'cancel'},
						{
							text: 'Open settings',
							onPress: () => void Linking.openSettings(),
						},
					],
				)
				return
			}

			const combined =
				await ExpoSpeechRecognitionModule.requestPermissionsAsync()
			if (!combined.granted) {
				Alert.alert(
					'Voice permission denied',
					'Mic / speech permission is still missing. Rebuild the app after updating permissions, or enable them in system settings.',
					[
						{text: 'Cancel', style: 'cancel'},
						{
							text: 'Open settings',
							onPress: () => void Linking.openSettings(),
						},
					],
				)
				return
			}

			setListening(true)
			ExpoSpeechRecognitionModule.start({
				lang: 'en-US',
				interimResults: true,
				continuous: false,
			})
		} catch (err) {
			setListening(false)
			Alert.alert('Voice input failed', String(err))
		}
	}

	const runChatLoad = () => {
		if (!isLocalLlmAvailable()) {
			Alert.alert(
				'llama.rn missing',
				'Rebuild the Android app after installing llama.rn.',
			)
			return
		}
		if (!localOnDisk) {
			Alert.alert(
				'No local model',
				'Import or download a GGUF under Agents → Models first.',
			)
			return
		}
		Alert.alert(
			'Load on-device model?',
			'llama.rn can crash the app if the GGUF is too large. Prefer a small Instruct Q4.',
			[
				{text: 'Cancel', style: 'cancel'},
				{
					text: 'Load',
					style: 'destructive',
					onPress: () => {
						void (async () => {
							setLoadingModel(true)
							setStatus('local · loading…')
							try {
								const result = await loadLocalModel(
									settings.localModelUri || undefined,
								)
								setLocalReady(result.ok)
								if (result.ok) {
									setStatus('local · ready')
									Alert.alert('Loaded', settings.localModelName || result.path)
								} else {
									setStatus('local · load failed')
									Alert.alert('Load failed', result.error)
								}
							} finally {
								setLoadingModel(false)
							}
						})()
					},
				},
			],
		)
	}

	const saveAgentDefault = async () => {
		const next = agents.map(a =>
			a.id === activeAgentId
				? {
						...a,
						defaultModel: {
							provider: settings.selectedProvider,
							model:
								settings.selectedModel ||
								settings.localModelName ||
								'local-gguf',
							modelMode: settings.modelMode,
						},
					}
				: a,
		)
		await setAgents(next)
		Alert.alert('Saved', `Default model stored for agent “${agentLabel}”.`)
	}

	const runLocal = async (
		text: string,
		pendingId: string,
		historyOverride?: LocalChatTurn[],
	) => {
		let memoryFacts: string[] = []
		if (api) {
			try {
				const mem = await api.getMemories(effectiveUserId)
				memoryFacts = mem.facts
					.slice(0, 12)
					.map(f => `${f.category}/${f.key}: ${f.value}`)
			} catch {
				/* offline */
			}
		}

		const history = historyOverride ?? turnsRef.current
		const reply = await generateLocalReply(text, '', undefined, {
			history,
			memoryFacts,
			agentLabel,
			uncensored: settings.localUncensored,
			onToken: partial => {
				setMessages(prev =>
					prev.map(m =>
						m.id === pendingId
							? {
									...m,
									text: partial || '…',
									pending: true,
									streaming: true,
								}
							: m,
					),
				)
			},
		})

		turnsRef.current = [
			...history,
			{role: 'user' as const, content: text},
			{role: 'assistant' as const, content: reply},
		].slice(-16)

		setMessages(prev =>
			prev.map(m =>
				m.id === pendingId
					? {...m, text: reply, pending: false, streaming: false}
					: m,
			),
		)
	}

	/** Send a user prompt (optionally without adding another user bubble). */
	const dispatchPrompt = async (
		text: string,
		opts?: {skipUserBubble?: boolean; historyOverride?: LocalChatTurn[]},
	) => {
		const trimmed = text.trim()
		if (!trimmed || busy) return
		setBusy(true)
		try {
			if (!opts?.skipUserBubble) {
				const userMsg: ChatMessage = {
					id: randomId(),
					role: 'user',
					text: trimmed,
					timestamp: Date.now(),
				}
				setMessages(prev => [...prev, userMsg])
			}

			// "remember …" → worker D1 brain (shared across platforms / Memories UI)
			const rememberFact = parseRememberIntent(trimmed)
			if (rememberFact) {
				const pendingId = randomId()
				setMessages(prev => [
					...prev,
					{
						id: pendingId,
						role: 'buddy',
						text: 'Saving to Buddy brain…',
						timestamp: Date.now(),
						pending: true,
					},
				])
				try {
					if (!api) throw new Error('Worker not configured')
					const key = `remember-${Date.now().toString(36)}`
					await api.createMemory({
						userId: effectiveUserId,
						category: 'explicit',
						key,
						value: rememberFact,
					})
					setMessages(prev =>
						prev.map(m =>
							m.id === pendingId
								? {
										...m,
										text: `✅ Stored in Buddy brain: “${rememberFact}”`,
										pending: false,
									}
								: m,
						),
					)
				} catch (err) {
					setMessages(prev =>
						prev.map(m =>
							m.id === pendingId
								? {
										...m,
										text: `Could not store memory: ${String(err)}`,
										pending: false,
									}
								: m,
						),
					)
				}
				return
			}

			const preferLocal =
				mode === 'local' ||
				(mode === 'hybrid' && localReady && !shouldEscalateToCloud(trimmed))

			if (preferLocal) {
				if (!isModelLoaded()) {
					if (mode === 'hybrid' && clientRef.current) {
						clientRef.current.send(trimmed)
						return
					}
					const pendingId = randomId()
					setMessages(prev => [
						...prev,
						{
							id: pendingId,
							role: 'buddy',
							text: 'Model not loaded. Open Agents → Models and tap Load.',
							timestamp: Date.now(),
						},
					])
					return
				}

				const pendingId = randomId()
				setMessages(prev => [
					...prev,
					{
						id: pendingId,
						role: 'buddy',
						text: '…',
						timestamp: Date.now(),
						pending: true,
						streaming: true,
					},
				])
				await runLocal(trimmed, pendingId, opts?.historyOverride)
				return
			}

			if (mode === 'hybrid' && !clientRef.current) {
				const pendingId = randomId()
				setMessages(prev => [
					...prev,
					{
						id: pendingId,
						role: 'buddy',
						text: 'Cloud socket not connected — check Settings / CLI_SECRET.',
						timestamp: Date.now(),
					},
				])
				return
			}

			const client = clientRef.current
			if (!client?.isOpen()) {
				await enqueueOffline(trimmed, effectiveUserId)
				setQueueCount((await loadOfflineQueue()).length)
				const pendingId = randomId()
				setMessages(prev => [
					...prev,
					{
						id: pendingId,
						role: 'buddy',
						text: 'Queued offline — will send when the worker reconnects.',
						timestamp: Date.now(),
					},
				])
				return
			}

			client.send(trimmed)
		} finally {
			setBusy(false)
		}
	}

	const send = useCallback(async () => {
		const text = input.trim()
		if (!text) return
		setInput('')
		await dispatchPrompt(text)
	}, [
		input,
		mode,
		localReady,
		settings.localUncensored,
		api,
		effectiveUserId,
		agentLabel,
		busy,
	])

	const openEdit = (msg: ChatMessage) => {
		if (msg.role !== 'user' || msg.pending || busy) return
		setEditTarget(msg)
		setEditDraft(msg.text)
	}

	const submitEdit = async () => {
		const target = editTarget
		const nextText = editDraft.trim()
		if (!target || !nextText) return
		setEditTarget(null)

		const idx = messagesRef.current.findIndex(m => m.id === target.id)
		if (idx < 0) return

		const kept = messagesRef.current.slice(0, idx)
		const edited: ChatMessage = {
			...target,
			text: nextText,
			timestamp: Date.now(),
		}
		const nextMsgs = [...kept, edited]
		setMessages(nextMsgs)
		syncTurns(kept)
		await dispatchPrompt(nextText, {
			skipUserBubble: true,
			historyOverride: turnsRef.current,
		})
	}

	const regenerateAt = async (buddyMsg: ChatMessage) => {
		if (buddyMsg.role !== 'buddy' || buddyMsg.pending || busy) return
		const list = messagesRef.current
		const idx = list.findIndex(m => m.id === buddyMsg.id)
		if (idx < 0) return

		let userIdx = -1
		for (let i = idx - 1; i >= 0; i--) {
			if (list[i]?.role === 'user') {
				userIdx = i
				break
			}
		}
		if (userIdx < 0) {
			Alert.alert('Cannot regenerate', 'No prior user message found.')
			return
		}

		const userMsg = list[userIdx]!
		const kept = list.slice(0, userIdx + 1)
		setMessages(kept)
		syncTurns(kept.slice(0, userIdx))
		await dispatchPrompt(userMsg.text, {
			skipUserBubble: true,
			historyOverride: turnsRef.current,
		})
	}

	const regenerateLast = async () => {
		const list = messagesRef.current
		for (let i = list.length - 1; i >= 0; i--) {
			if (list[i]?.role === 'buddy' && !list[i]?.pending) {
				await regenerateAt(list[i]!)
				return
			}
		}
		Alert.alert('Nothing to regenerate')
	}

	const statusColor =
		status === 'connected' ||
		status.includes('ready') ||
		status.includes('local+cloud')
			? colors.success
			: status.includes('configure') ||
				  status === 'error' ||
				  status.includes('load model')
				? colors.red
				: colors.cyan

	return (
		<KeyboardAvoidingView
			style={screenStyle}
			behavior={Platform.OS === 'android' ? 'height' : undefined}
			keyboardVerticalOffset={80}
		>
			<View
				style={{
					paddingHorizontal: spacing.md,
					paddingVertical: spacing.sm,
					borderBottomWidth: 1,
					borderColor: colors.border,
					backgroundColor: colors.surface,
					gap: spacing.xs,
				}}
			>
				<View
					style={{
						flexDirection: 'row',
						alignItems: 'center',
						gap: spacing.sm,
					}}
				>
					<View
						style={{
							width: 8,
							height: 8,
							borderRadius: 4,
							backgroundColor: statusColor,
						}}
					/>
					<Text
						style={[
							bodyStyle,
							{color: colors.textMuted, fontSize: 12, flex: 1},
						]}
						numberOfLines={1}
					>
						{effectiveUserId} · {status}
						{settings.localUncensored && localReady ? ' · uncensored' : ''}
					</Text>
					<Pressable
						onPress={() => setThreadsOpen(true)}
						hitSlop={8}
					>
						<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
							Threads{queueCount > 0 ? ` · Q${queueCount}` : ''}
						</Text>
					</Pressable>
					<Pressable
						onPress={clearThread}
						hitSlop={8}
					>
						<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
							New
						</Text>
					</Pressable>
					<Pressable
						onPress={() => void regenerateLast()}
						hitSlop={8}
						disabled={busy}
					>
						<Text
							style={[
								bodyStyle,
								{
									color: busy ? colors.textMuted : colors.cyan,
									fontSize: 12,
								},
							]}
						>
							Regen
						</Text>
					</Pressable>
					<Pressable
						onPress={() => void exportThread()}
						hitSlop={8}
					>
						<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
							Share
						</Text>
					</Pressable>
				</View>
				{(mode === 'local' ||
					mode === 'hybrid' ||
					settings.selectedProvider === 'local') &&
				localOnDisk &&
				!localReady ? (
					<TerminalButton
						label={loadingModel ? 'Loading model…' : 'Load local model'}
						variant="active"
						disabled={loadingModel}
						onPress={runChatLoad}
					/>
				) : null}
				{(mode === 'local' || settings.selectedProvider === 'local') &&
				localReady ? (
					<Pressable
						onPress={() =>
							void updateSettings({
								localUncensored: !settings.localUncensored,
							})
						}
						style={{
							alignSelf: 'flex-start',
							borderWidth: 1,
							borderColor: settings.localUncensored
								? colors.yellow
								: colors.border,
							backgroundColor: settings.localUncensored
								? colors.activeYellowFill
								: colors.dimFill,
							borderRadius: radius,
							paddingHorizontal: spacing.sm,
							paddingVertical: 4,
						}}
					>
						<Text
							style={[
								bodyStyle,
								{
									color: settings.localUncensored
										? colors.yellow
										: colors.textMuted,
									fontSize: 11,
									fontWeight: '700',
								},
							]}
						>
							{settings.localUncensored ? 'Uncensored: on' : 'Uncensored: off'}
						</Text>
					</Pressable>
				) : null}
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Swap active model"
					onPress={() => {
						setPickerSearch('')
						setPickerOpen(true)
					}}
					style={({pressed}) => ({
						flexDirection: 'row',
						alignItems: 'center',
						gap: spacing.sm,
						borderWidth: 1,
						borderColor: colors.primary,
						backgroundColor: pressed ? colors.pressFill : colors.activeFill,
						borderRadius: radius,
						paddingHorizontal: spacing.md,
						paddingVertical: spacing.sm,
					})}
				>
					<Text
						style={[bodyStyle, {color: colors.primary, fontSize: 13, flex: 1}]}
						numberOfLines={1}
					>
						{activeLabel}
					</Text>
					<Text
						style={[
							bodyStyle,
							{color: colors.cyan, fontSize: 12, fontWeight: '700'},
						]}
					>
						Swap
					</Text>
				</Pressable>
			</View>

			<FlatList
				data={messages}
				keyExtractor={item => item.id}
				contentContainerStyle={{padding: spacing.md, gap: spacing.sm}}
				ListEmptyComponent={
					<Text
						style={[
							bodyStyle,
							{color: colors.textMuted, marginTop: spacing.xl},
						]}
					>
						{mode === 'local'
							? 'Local Buddy streams tokens on-device. Load an Instruct GGUF first.'
							: mode === 'hybrid'
								? 'Hybrid: easy prompts use local when loaded; harder ones go to the worker.'
								: 'Send a message to start chatting with Buddy.'}
					</Text>
				}
				renderItem={({item}) => {
					const isUser = item.role === 'user'
					const canAct = !item.pending && !busy && !item.streaming
					return (
						<View
							style={{
								alignSelf: isUser ? 'flex-end' : 'flex-start',
								maxWidth: '88%',
								borderRadius: radius,
								backgroundColor: isUser ? colors.activeFill : colors.surface,
								borderWidth: 1,
								borderColor: isUser ? colors.primary : colors.border,
								paddingVertical: spacing.sm,
								paddingHorizontal: spacing.md,
							}}
						>
							<View
								style={{
									flexDirection: 'row',
									alignItems: 'center',
									justifyContent: 'space-between',
									gap: spacing.sm,
									marginBottom: 2,
								}}
							>
								<Text
									style={[
										bodyStyle,
										{
											color: isUser ? colors.primary : colors.cyan,
											fontSize: 11,
											fontWeight: '700',
										},
									]}
								>
									{isUser ? 'You' : item.streaming ? 'Buddy …' : 'Buddy'}
								</Text>
								{canAct ? (
									<Pressable
										hitSlop={8}
										onPress={() =>
											isUser ? openEdit(item) : void regenerateAt(item)
										}
									>
										<Text
											style={[
												bodyStyle,
												{color: colors.textMuted, fontSize: 11},
											]}
										>
											{isUser ? 'Edit' : 'Regen'}
										</Text>
									</Pressable>
								) : null}
							</View>
							<Text
								style={[
									bodyStyle,
									{color: item.pending ? colors.textMuted : colors.text},
								]}
							>
								{item.text}
							</Text>
						</View>
					)
				}}
			/>

			<View
				style={{
					flexDirection: 'row',
					gap: spacing.sm,
					padding: spacing.md,
					borderTopWidth: 1,
					borderColor: colors.border,
					backgroundColor: colors.surface,
					alignItems: 'stretch',
				}}
			>
				<TerminalButton
					label={listening ? '…' : 'Mic'}
					variant={listening ? 'active' : 'muted'}
					onPress={() => void toggleVoice()}
					style={{justifyContent: 'center', minWidth: 52}}
				/>
				<TerminalButton
					label="Img"
					variant="muted"
					onPress={() => void attachImage()}
					style={{justifyContent: 'center', minWidth: 48}}
				/>
				<TerminalInput
					value={input}
					onChangeText={setInput}
					placeholder={listening ? 'Listening…' : 'Message…'}
					style={{flex: 1}}
					onSubmitEditing={() => void send()}
				/>
				<TerminalButton
					label="Send"
					variant={canSend ? 'active' : 'muted'}
					disabled={!canSend}
					onPress={() => void send()}
					style={{justifyContent: 'center', minWidth: 72}}
				/>
			</View>

			<Modal
				visible={threadsOpen}
				animationType="slide"
				transparent
				onRequestClose={() => setThreadsOpen(false)}
			>
				<Pressable
					style={{
						flex: 1,
						backgroundColor: 'rgba(0,0,0,0.55)',
						justifyContent: 'flex-end',
					}}
					onPress={() => setThreadsOpen(false)}
				>
					<Pressable
						onPress={e => e.stopPropagation()}
						style={{
							maxHeight: '70%',
							backgroundColor: colors.surface,
							borderTopLeftRadius: radius + 4,
							borderTopRightRadius: radius + 4,
							borderWidth: 1,
							borderColor: colors.border,
							padding: spacing.md,
							gap: spacing.sm,
						}}
					>
						<Text style={[bodyStyle, {fontWeight: '700', fontSize: 16}]}>
							Chat threads
						</Text>
						<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 12}]}>
							Stored on this device. Offline queue: {queueCount}
						</Text>
						<ScrollView style={{maxHeight: 360}}>
							{threads.map(t => (
								<View
									key={t.id}
									style={{
										flexDirection: 'row',
										alignItems: 'center',
										gap: spacing.sm,
										paddingVertical: spacing.sm,
										borderBottomWidth: 1,
										borderColor: colors.border,
									}}
								>
									<Pressable
										style={{flex: 1}}
										onPress={() => openThread(t)}
									>
										<Text
											style={[
												bodyStyle,
												{
													color:
														t.id === threadId ? colors.primary : colors.text,
													fontWeight: t.id === threadId ? '700' : '500',
												},
											]}
											numberOfLines={1}
										>
											{t.title}
										</Text>
										<Text
											style={[
												bodyStyle,
												{color: colors.textMuted, fontSize: 11},
											]}
										>
											{new Date(t.updatedAt).toLocaleString()} ·{' '}
											{t.messages.length} msgs
										</Text>
									</Pressable>
									<Pressable
										hitSlop={8}
										onPress={() => removeThread(t.id)}
									>
										<Text
											style={[bodyStyle, {color: colors.red, fontSize: 12}]}
										>
											Del
										</Text>
									</Pressable>
								</View>
							))}
						</ScrollView>
						<TerminalButton
							label="Close"
							variant="muted"
							onPress={() => setThreadsOpen(false)}
						/>
					</Pressable>
				</Pressable>
			</Modal>

			<Modal
				visible={editTarget != null}
				animationType="fade"
				transparent
				onRequestClose={() => setEditTarget(null)}
			>
				<Pressable
					style={{
						flex: 1,
						backgroundColor: 'rgba(0,0,0,0.55)',
						justifyContent: 'center',
						padding: spacing.lg,
					}}
					onPress={() => setEditTarget(null)}
				>
					<Pressable
						onPress={e => e.stopPropagation()}
						style={{
							backgroundColor: colors.surface,
							borderRadius: radius + 2,
							borderWidth: 1,
							borderColor: colors.border,
							padding: spacing.md,
							gap: spacing.sm,
						}}
					>
						<Text style={[bodyStyle, {fontWeight: '700', fontSize: 16}]}>
							Edit message
						</Text>
						<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 12}]}>
							Saves the edit and regenerates from this point (later messages are
							removed).
						</Text>
						<TerminalInput
							value={editDraft}
							onChangeText={setEditDraft}
							multiline
							style={{minHeight: 96, textAlignVertical: 'top'}}
							autoFocus
						/>
						<View style={{flexDirection: 'row', gap: spacing.sm}}>
							<TerminalButton
								label="Cancel"
								variant="muted"
								style={{flex: 1}}
								onPress={() => setEditTarget(null)}
							/>
							<TerminalButton
								label="Save & resend"
								variant="active"
								style={{flex: 1}}
								disabled={!editDraft.trim() || busy}
								onPress={() => void submitEdit()}
							/>
						</View>
					</Pressable>
				</Pressable>
			</Modal>

			<Modal
				visible={pickerOpen}
				animationType="slide"
				transparent
				onRequestClose={() => setPickerOpen(false)}
			>
				<Pressable
					style={{
						flex: 1,
						backgroundColor: 'rgba(0,0,0,0.55)',
						justifyContent: 'flex-end',
					}}
					onPress={() => setPickerOpen(false)}
				>
					<Pressable
						onPress={e => e.stopPropagation()}
						style={{
							backgroundColor: colors.surface,
							borderTopLeftRadius: radius + 4,
							borderTopRightRadius: radius + 4,
							borderWidth: 1,
							borderColor: colors.border,
							maxHeight: '75%',
							padding: spacing.md,
							gap: spacing.sm,
						}}
					>
						<Text style={[bodyStyle, {fontWeight: '700', fontSize: 16}]}>
							Active model
						</Text>
						<View style={{flexDirection: 'row', gap: spacing.xs}}>
							{(
								[
									['cloud', 'Cloud'],
									['local', 'Local'],
									['hybrid', 'Hybrid'],
								] as const
							).map(([id, label]) => (
								<TerminalButton
									key={id}
									label={label}
									variant={mode === id ? 'active' : 'muted'}
									style={{flex: 1}}
									onPress={() => void updateSettings({modelMode: id})}
								/>
							))}
						</View>
						<TerminalInput
							value={pickerSearch}
							onChangeText={setPickerSearch}
							placeholder="Filter favorites / recent…"
							autoCapitalize="none"
							autoCorrect={false}
						/>
						<ScrollView style={{maxHeight: 280}}>
							{filteredPickerOptions.length === 0 ? (
								<Text
									style={[
										bodyStyle,
										{color: colors.textMuted, marginVertical: spacing.sm},
									]}
								>
									No matches — pin models under Agents → Models.
								</Text>
							) : null}
							{filteredPickerOptions.map(opt => {
								const active =
									settings.selectedProvider === opt.provider &&
									(settings.selectedModel === opt.model ||
										(opt.provider === 'local' &&
											settings.selectedProvider === 'local'))
								return (
									<TerminalButton
										key={favoriteKey(opt)}
										label={
											(active ? '✓ ' : '') +
											shortModelLabel(opt.provider, opt.model)
										}
										variant={active ? 'active' : 'muted'}
										style={{marginTop: spacing.xs}}
										onPress={() => void applyModel(opt)}
									/>
								)
							})}
						</ScrollView>
						<TerminalButton
							label="Save as agent default"
							variant="primary"
							onPress={() => void saveAgentDefault()}
						/>
						<TerminalButton
							label="Close"
							variant="muted"
							onPress={() => setPickerOpen(false)}
						/>
					</Pressable>
				</Pressable>
			</Modal>
		</KeyboardAvoidingView>
	)
}
