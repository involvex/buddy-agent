import React, {useCallback, useEffect, useRef, useState} from 'react'
import {
	FlatList,
	KeyboardAvoidingView,
	Platform,
	Text,
	TextInput,
	View,
} from 'react-native'

import {BuddyChatClient, type ChatMessage} from '../chat-client'
import {TerminalButton} from '../components/TerminalButton'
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
			const reply = await generateLocalReply(text, historyRef.current)
			historyRef.current += `\nAssistant: ${reply}`
			setMessages(prev =>
				prev.map(m =>
					m.id === pendingId ? {...m, text: reply, pending: false} : m,
				),
			)
			return
		}

		clientRef.current?.send(text)
	}, [input, isLocal])

	return (
		<KeyboardAvoidingView
			style={screenStyle}
			behavior={Platform.OS === 'android' ? 'height' : undefined}
			keyboardVerticalOffset={80}
		>
			<View
				style={{
					padding: spacing.sm,
					borderBottomWidth: 1,
					borderColor: colors.border,
				}}
			>
				<Text style={[bodyStyle, {color: colors.cyan, fontSize: 11}]}>
					agent:{effectiveUserId} | mode:{isLocal ? 'LOCAL' : 'WS'} | {status}
				</Text>
			</View>
			<FlatList
				data={messages}
				keyExtractor={item => item.id}
				contentContainerStyle={{padding: spacing.md, gap: spacing.sm}}
				renderItem={({item}) => (
					<View
						style={{
							borderLeftWidth: 2,
							borderLeftColor:
								item.role === 'user' ? colors.yellow : colors.primary,
							paddingLeft: spacing.sm,
						}}
					>
						<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 10}]}>
							{item.role === 'user' ? 'YOU' : 'BUDDY'}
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
				)}
			/>
			<View
				style={{
					flexDirection: 'row',
					gap: spacing.sm,
					padding: spacing.md,
					borderTopWidth: 1,
					borderColor: colors.border,
				}}
			>
				<TextInput
					value={input}
					onChangeText={setInput}
					placeholder="message..."
					placeholderTextColor={colors.textMuted}
					style={[
						bodyStyle,
						{
							flex: 1,
							borderWidth: 1,
							borderColor: colors.border,
							padding: spacing.sm,
							color: colors.primary,
						},
					]}
					onSubmitEditing={() => void send()}
				/>
				<TerminalButton
					label="SEND"
					onPress={() => void send()}
				/>
			</View>
		</KeyboardAvoidingView>
	)
}
