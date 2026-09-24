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
import {generateLocalReply} from '../local-llm'
import {bodyStyle, colors, screenStyle, spacing} from '../theme'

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
			setStatus('local')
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
		status === 'open' || status === 'local'
			? colors.primary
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
					borderBottomWidth: 2,
					borderColor: colors.borderBright,
					backgroundColor: colors.dimFill,
					flexDirection: 'row',
					alignItems: 'center',
					gap: spacing.sm,
				}}
			>
				<View
					style={{
						width: 8,
						height: 8,
						backgroundColor: statusColor,
					}}
				/>
				<Text
					style={[bodyStyle, {color: colors.cyan, fontSize: 11, flex: 1}]}
					numberOfLines={1}
				>
					{effectiveUserId} · {isLocal ? 'LOCAL' : 'WS'} · {status}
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
						{'>'} awaiting input_
					</Text>
				}
				renderItem={({item}) => {
					const isUser = item.role === 'user'
					return (
						<View
							style={{
								borderLeftWidth: 3,
								borderLeftColor: isUser ? colors.yellow : colors.primary,
								backgroundColor: isUser
									? colors.activeYellowFill
									: colors.activeFill,
								paddingVertical: spacing.sm,
								paddingHorizontal: spacing.sm,
							}}
						>
							<Text
								style={[
									bodyStyle,
									{
										color: isUser ? colors.yellow : colors.primary,
										fontSize: 10,
										fontWeight: '700',
										letterSpacing: 1,
										marginBottom: 2,
									},
								]}
							>
								{isUser ? 'YOU' : 'BUDDY'}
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
					borderTopWidth: 2,
					borderColor: colors.borderBright,
					backgroundColor: colors.dimFill,
					alignItems: 'stretch',
				}}
			>
				<TerminalInput
					value={input}
					onChangeText={setInput}
					placeholder="message..."
					style={{flex: 1}}
					onSubmitEditing={() => void send()}
				/>
				<TerminalButton
					label="SEND"
					variant={canSend ? 'active' : 'muted'}
					disabled={!canSend}
					onPress={() => void send()}
					style={{justifyContent: 'center', minWidth: 72}}
				/>
			</View>
		</KeyboardAvoidingView>
	)
}
