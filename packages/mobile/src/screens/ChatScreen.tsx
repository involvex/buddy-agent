import {useFocusEffect} from '@react-navigation/native'
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {
	FlatList,
	KeyboardAvoidingView,
	Modal,
	Platform,
	Pressable,
	ScrollView,
	Text,
	View,
} from 'react-native'

import {BuddyChatClient, type ChatMessage} from '../chat-client'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {
	generateLocalReply,
	isLocalModelDownloaded,
	isModelLoaded,
	type LocalChatTurn,
} from '../local-llm'
import {bodyStyle, colors, radius, screenStyle, spacing} from '../theme'
import type {FavoriteModel, ProviderId} from '../types'
import {favoriteKey} from '../types'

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

export function ChatScreen(): React.JSX.Element {
	const {settings, updateSettings, effectiveUserId, api, agents, activeAgentId} =
		useApp()
	const [messages, setMessages] = useState<ChatMessage[]>([])
	const [input, setInput] = useState('')
	const [status, setStatus] = useState<string>('idle')
	const [pickerOpen, setPickerOpen] = useState(false)
	const [localOnDisk, setLocalOnDisk] = useState(false)
	const clientRef = useRef<BuddyChatClient | null>(null)
	const turnsRef = useRef<LocalChatTurn[]>([])

	const isLocal = settings.modelMode === 'local'
	const canSend = input.trim().length > 0
	const agentLabel =
		agents.find(a => a.id === activeAgentId)?.label ?? activeAgentId

	const activeLabel = shortModelLabel(
		settings.selectedProvider,
		settings.selectedModel ||
			(isLocal ? settings.localModelName || 'GGUF' : '(none)'),
	)

	const pickerOptions = useMemo(() => {
		const opts: FavoriteModel[] = []
		const seen = new Set<string>()
		const push = (fav: FavoriteModel) => {
			const key = favoriteKey(fav)
			if (seen.has(key)) return
			seen.add(key)
			opts.push(fav)
		}

		push({
			provider: settings.selectedProvider,
			model:
				settings.selectedModel ||
				(settings.modelMode === 'local'
					? settings.localModelName || 'local-gguf'
					: settings.selectedModel),
		})

		for (const fav of settings.favoriteModels ?? []) {
			push(fav)
		}

		if (localOnDisk && settings.localModelName) {
			push({provider: 'local', model: settings.localModelName})
		} else if (localOnDisk) {
			push({provider: 'local', model: 'local-gguf'})
		}

		return opts.filter(o => o.model.trim().length > 0)
	}, [settings, localOnDisk])

	const refreshLocalStatus = useCallback(() => {
		if (!isLocal) return
		setStatus(isModelLoaded() ? 'local · ready' : 'local · load model first')
	}, [isLocal])

	useFocusEffect(
		useCallback(() => {
			refreshLocalStatus()
			void isLocalModelDownloaded(settings.localModelUri || undefined).then(
				setLocalOnDisk,
			)
		}, [refreshLocalStatus, settings.localModelUri]),
	)

	useEffect(() => {
		if (isLocal) {
			clientRef.current?.disconnect()
			clientRef.current = null
			refreshLocalStatus()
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
			onStatus: s => setStatus(s),
		})
		clientRef.current = client
		client.connect()

		return () => {
			client.disconnect()
			clientRef.current = null
		}
	}, [
		isLocal,
		settings.workerUrl,
		settings.cliSecret,
		effectiveUserId,
		refreshLocalStatus,
	])

	const applyModel = async (fav: FavoriteModel) => {
		if (fav.provider === 'local') {
			await updateSettings({
				modelMode: 'local',
				selectedProvider: 'local',
				selectedModel: fav.model || settings.localModelName || 'local-gguf',
			})
		} else {
			await updateSettings({
				modelMode: 'cloud',
				selectedProvider: fav.provider,
				selectedModel: fav.model,
			})
		}
		setPickerOpen(false)
	}

	const send = useCallback(async () => {
		const text = input.trim()
		if (!text) return

		const userMsg: ChatMessage = {
			id: randomId(),
			role: 'user',
			text,
			timestamp: Date.now(),
		}
		setMessages(prev => [...prev, userMsg])
		setInput('')

		if (isLocal) {
			const pendingId = randomId()
			setMessages(prev => [
				...prev,
				{
					id: pendingId,
					role: 'buddy',
					text: '…',
					timestamp: Date.now(),
					pending: true,
				},
			])

			let memoryFacts: string[] = []
			if (api) {
				try {
					const mem = await api.getMemories(effectiveUserId)
					memoryFacts = mem.facts
						.slice(0, 12)
						.map(f => `${f.category}/${f.key}: ${f.value}`)
				} catch {
					/* offline brain still works without memory */
				}
			}

			const reply = await generateLocalReply(text, '', undefined, {
				history: turnsRef.current,
				memoryFacts,
				agentLabel,
				uncensored: settings.localUncensored,
			})

			turnsRef.current = [
				...turnsRef.current,
				{role: 'user' as const, content: text},
				{role: 'assistant' as const, content: reply},
			].slice(-16)

			setMessages(prev =>
				prev.map(m =>
					m.id === pendingId ? {...m, text: reply, pending: false} : m,
				),
			)
			refreshLocalStatus()
			return
		}

		clientRef.current?.send(text)
	}, [
		input,
		isLocal,
		settings.localUncensored,
		api,
		effectiveUserId,
		agentLabel,
		refreshLocalStatus,
	])

	const statusColor =
		status === 'connected' || status.startsWith('local · ready')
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
						{isLocal && settings.localUncensored ? ' · uncensored' : ''}
					</Text>
				</View>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Swap active model"
					onPress={() => setPickerOpen(true)}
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
						{isLocal
							? 'Local Buddy uses the same brain prompt + worker memory when online. Load an Instruct GGUF under Agents → Models first (not mmproj).'
							: 'Send a message to start chatting with Buddy.'}
					</Text>
				}
				renderItem={({item}) => {
					const isUser = item.role === 'user'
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
							<Text
								style={[
									bodyStyle,
									{
										color: isUser ? colors.primary : colors.cyan,
										fontSize: 11,
										fontWeight: '700',
										marginBottom: 2,
									},
								]}
							>
								{isUser ? 'You' : 'Buddy'}
							</Text>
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
				<TerminalInput
					value={input}
					onChangeText={setInput}
					placeholder="Message…"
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
							maxHeight: '70%',
							padding: spacing.md,
							gap: spacing.sm,
						}}
					>
						<Text style={[bodyStyle, {fontWeight: '700', fontSize: 16}]}>
							Active model
						</Text>
						<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 12}]}>
							Favorites and current selection. Pin more under Agents → Models.
						</Text>
						<ScrollView style={{maxHeight: 360}}>
							{pickerOptions.map(opt => {
								const active =
									settings.selectedProvider === opt.provider &&
									(settings.selectedModel === opt.model ||
										(opt.provider === 'local' &&
											settings.modelMode === 'local'))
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
