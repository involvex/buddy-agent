import React, {useCallback, useEffect, useRef, useState} from 'react'
import {
	FlatList,
	KeyboardAvoidingView,
	Platform,
	Text,
	View,
} from 'react-native'

import {BuddyChatClient, type ChatMessage} from '../chat-client'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {generateLocalReply, isModelLoaded} from '../local-llm'
import {bodyStyle, colors, radius, screenStyle, spacing} from '../theme'

function randomId(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

export function ChatScreen(): React.JSX.Element {
	const {settings, effectiveUserId} = useApp()
	const [messages, setMessages] = useState<ChatMessage[]>([])
	const [input, setInput] = useState('')
	const [status, setStatus] = useState<string>('idle')
	const clientRef = useRef<BuddyChatClient | null>(null)
	const historyRef = useRef('')

	const isLocal = settings.modelMode === 'local'
	const canSend = input.trim().length > 0

	useEffect(() => {
		if (isLocal) {
			clientRef.current?.disconnect()
			clientRef.current = null
			setStatus(isModelLoaded() ? 'local · ready' : 'local · load model first')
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
	}, [isLocal, settings.workerUrl, settings.cliSecret, effectiveUserId])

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
		historyRef.current += `\nUser: ${text}`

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
			const reply = await generateLocalReply(
				text,
				historyRef.current,
				settings.localModelUri || undefined,
			)
			historyRef.current += `\nAssistant: ${reply}`
			setMessages(prev =>
				prev.map(m =>
					m.id === pendingId ? {...m, text: reply, pending: false} : m,
				),
			)
			return
		}

		clientRef.current?.send(text)
	}, [input, isLocal, settings.localModelUri])

	const statusColor =
		status === 'connected' || status.startsWith('local · ready')
			? colors.success
			: status.includes('configure') || status === 'error'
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
					style={[bodyStyle, {color: colors.textMuted, fontSize: 12, flex: 1}]}
					numberOfLines={1}
				>
					{effectiveUserId} · {isLocal ? 'Local' : 'Cloud'} · {status}
				</Text>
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
							? 'Local mode — load a GGUF under Agents → Models, then send a message.'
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
		</KeyboardAvoidingView>
	)
}
