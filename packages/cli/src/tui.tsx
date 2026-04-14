import {
	BuddyClient,
	type ChatMessage,
	type ConnectionStatus,
	type TelegramSyncStatus,
	type TelegramMessage,
} from './client.js'
import {
	type CommandRegistry,
	type RegisteredCliCommand,
} from './commands/index.js'
import {type ReactElement, useCallback, useEffect, useState} from 'react'
import {getTheme, type Theme, type ThemeName} from './themes.js'
import {Box, Text, useApp, useInput} from 'ink'
import {loadTheme} from './theme-config.js'
import {type CliConfig} from './config.js'
import {Hud} from './components/hud.js'
import TextInput from 'ink-text-input'
import clear from 'clear'

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']

function useSpinner(active: boolean): string {
	const [frame, setFrame] = useState(0)

	useEffect(() => {
		if (!active) return

		const id = setInterval(
			() =>
				setFrame(currentFrame => (currentFrame + 1) % SPINNER_FRAMES.length),
			80,
		)
		return () => clearInterval(id)
	}, [active])

	return SPINNER_FRAMES[frame] ?? '⠋'
}

function createMessage(role: ChatMessage['role'], text: string): ChatMessage {
	return {
		id: crypto.randomUUID(),
		role,
		text,
		timestamp: Date.now(),
		source: 'websocket',
	}
}

function createTelegramMessage(
	role: ChatMessage['role'],
	text: string,
	telegramMsg: TelegramMessage,
	pending = false,
): ChatMessage {
	return {
		id: String(telegramMsg.message_id),
		role,
		text,
		timestamp: telegramMsg.date * 1000,
		source: 'telegram',
		telegramMessageId: telegramMsg.message_id,
		pending,
	}
}

function getCommandArgs(text: string): string {
	const trimmed = text.trim()
	const firstSpace = trimmed.indexOf(' ')
	if (firstSpace === -1) return ''

	return trimmed.slice(firstSpace + 1).trim()
}

function toErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

function getAutocompleteQuery(input: string): string | null {
	const trimmedInput = input.trimStart()
	if (!trimmedInput.startsWith('/')) return null

	const commandText = trimmedInput.slice(1)
	if (commandText.includes(' ')) return null

	return commandText
}

function statusDot(status: ConnectionStatus): string {
	switch (status) {
		case 'connected':
			return '● connected'
		case 'connecting':
			return '○ connecting…'
		case 'disconnected':
			return '○ reconnecting…'
		case 'error':
			return '✕ error'
	}
}

function telegramSyncDot(status: TelegramSyncStatus): string {
	switch (status) {
		case 'syncing':
			return '● TG syncing'
		case 'idle':
			return '○ TG idle'
		case 'error':
			return '✕ TG error'
	}
}

interface AppProps {
	config: CliConfig
	commandRegistry: CommandRegistry
	startupWarnings?: string[]
}

export function App({
	config,
	commandRegistry,
	startupWarnings = [],
}: AppProps): ReactElement {
	const {exit} = useApp()
	const [messages, setMessages] = useState<ChatMessage[]>(() =>
		startupWarnings.map(warning => createMessage('buddy', warning)),
	)
	const [input, setInput] = useState('')
	const [inputInstanceKey, setInputInstanceKey] = useState(0)
	const [inputHistory, setInputHistory] = useState<string[]>([])
	const [historyIndex, setHistoryIndex] = useState(-1)
	const [status, setStatus] = useState<ConnectionStatus>('connecting')
	const [telegramStatus, setTelegramStatus] =
		useState<TelegramSyncStatus>('idle')
	const [waiting, setWaiting] = useState(false)
	const spinnerFrame = useSpinner(waiting)
	const [themeName, setThemeName] = useState<ThemeName>(() => loadTheme())
	const theme = getTheme(themeName)
	const [client] = useState(
		() =>
			new BuddyClient({
				workerUrl: config.workerUrl,
				userId: config.userId,
				secret: config.secret,
				onMessage: message => {
					setMessages(prev => [...prev, message])
					setWaiting(false)
					if (message.role === 'buddy') {
						client.sendReplyToTelegram(message.text).catch(() => {})
					}
				},
				onStatus: nextStatus => setStatus(nextStatus),
			}),
	)

	useEffect(() => {
		client.connect()
		return () => client.disconnect()
	}, [client])

	useEffect(() => {
		const chatId = process.env.TELEGRAM_CHAT_ID
		if (!chatId || !process.env.TELEGRAM_BOT_TOKEN) {
			return
		}

		client.initTelegramSync(
			chatId,
			telegramMsg => {
				setMessages(prev => {
					const existing = prev.find(
						m => m.telegramMessageId === telegramMsg.message_id,
					)
					if (existing) return prev

					return [
						...prev,
						createTelegramMessage('user', telegramMsg.text ?? '', telegramMsg),
					]
				})
			},
			setTelegramStatus,
		)

		return () => {
			client.stopTelegramSync()
		}
	}, [client])

	const addMessage = useCallback((role: ChatMessage['role'], text: string) => {
		setMessages(prev => [...prev, createMessage(role, text)])
	}, [])

	const handleExit = useCallback(() => {
		client.disconnect()
		exit()
	}, [client, exit])

	const commandQuery = getAutocompleteQuery(input)
	const commandSuggestions =
		commandQuery === null ? [] : commandRegistry.matchPrefix(commandQuery)

	const runLocalCommand = useCallback(
		async (command: RegisteredCliCommand, text: string) => {
			try {
				const result = await command.execute?.({
					args: getCommandArgs(text),
					commandName: command.name,
					rawInput: text,
					config,
					addMessage: message => addMessage(message.role, message.text),
					clearMessages: () => setMessages([]),
					clearScreen: () => clear(),
					exit: handleExit,
					getHelpText: () => commandRegistry.getHelpText(),
					themeName,
					setTheme: setThemeName,
				})

				if (result?.type === 'send') {
					addMessage('user', text)
					setWaiting(true)
					client.send(result.text)
				}
			} catch (error) {
				addMessage(
					'buddy',
					`Command /${command.name} failed: ${toErrorMessage(error)}`,
				)
			}
		},
		[addMessage, client, commandRegistry, config, handleExit, themeName],
	)

	useInput((input, key) => {
		if (key.tab && commandQuery !== null) {
			const completion = commandRegistry.completePrefix(commandQuery)
			if (completion) {
				setInput(completion)
				setInputInstanceKey(currentKey => currentKey + 1)
				return
			}
			return
		}
		if (key.ctrl && key.escape) {
			handleExit()
			return
		}
		if (key.upArrow) {
			if (historyIndex < inputHistory.length - 1) {
				const newIndex = historyIndex + 1
				setHistoryIndex(newIndex)
				setInput(inputHistory[newIndex] ?? '')
			}
			return
		}
		if (key.downArrow) {
			if (historyIndex > -1) {
				const newIndex = historyIndex - 1
				setHistoryIndex(newIndex)
				setInput(newIndex === -1 ? '' : (inputHistory[newIndex] ?? ''))
			}
			return
		}
	})

	const handleSubmit = useCallback(
		async (value: string) => {
			const text = value.trim()
			setInput('')
			setHistoryIndex(-1)
			if (!text) return

			if (text.trim()) {
				setInputHistory(prev => [text, ...prev.slice(0, 49)])
			}

			const command = commandRegistry.resolve(text)
			if (command?.scope === 'local') {
				void runLocalCommand(command, text)
				return
			}

			addMessage('user', text)
			setWaiting(true)
			client.send(text)
		},
		[addMessage, client, commandRegistry, runLocalCommand],
	)

	const visibleMessages = messages.slice(-20)

	const statusColor =
		status === 'connected'
			? theme.statusConnected
			: status === 'error'
				? theme.statusError
				: theme.statusConnecting

	return (
		<Box
			flexDirection="column"
			width="100%"
		>
			<Box
				borderStyle="round"
				borderColor={
					theme.border as
						| 'gray'
						| 'white'
						| 'green'
						| 'magenta'
						| 'yellow'
						| 'cyan'
						| 'blue'
						| 'red'
						| 'black'
				}
				paddingX={1}
			>
				<Text
					bold
					color={theme.accent}
				>
					buddy-agent
				</Text>
				<Text color={theme.foreground}> • cli:{config.userId} • </Text>
				<Text color={statusColor}>{statusDot(status)}</Text>
				<Text color={theme.foreground}> </Text>
				<Text
					color={
						telegramStatus === 'syncing'
							? 'green'
							: telegramStatus === 'error'
								? 'red'
								: 'gray'
					}
				>
					{telegramSyncDot(telegramStatus)}
				</Text>
			</Box>

			<Box
				flexDirection="column"
				paddingX={2}
				paddingY={1}
				flexGrow={1}
			>
				{visibleMessages.length === 0 && (
					<Text
						color={theme.foreground}
						dimColor
					>
						Type a message to start chatting. Use /help for commands.
					</Text>
				)}
				{visibleMessages.map(message => (
					<Box
						key={message.id}
						flexDirection="column"
						marginBottom={1}
					>
						<Text
							bold
							color={message.role === 'user' ? theme.userText : theme.buddyText}
						>
							[{message.role === 'user' ? 'you' : 'buddy'}
							{message.source === 'telegram' ? ' TG' : ''}
							{message.pending ? ' sending...' : ''}]
						</Text>
						<Text color={theme.foreground}>{message.text}</Text>
					</Box>
				))}
				{waiting && (
					<Box>
						<Text color="yellow">{spinnerFrame} Thinking…</Text>
					</Box>
				)}
			</Box>

			{commandQuery !== null && commandSuggestions.length > 0 && (
				<Box
					flexDirection="column"
					paddingX={2}
					marginBottom={1}
				>
					<Text
						color={theme.foreground}
						dimColor
					>
						{commandQuery.length === 0
							? 'Available commands'
							: `Matching commands for /${commandQuery}`}
					</Text>
					{commandSuggestions.map(command => (
						<Text
							key={command.name}
							color={theme.foreground}
							dimColor
						>
							{command.usage ?? `/${command.name}`} - {command.description}
						</Text>
					))}
				</Box>
			)}

			<Hud theme={theme} />

			<Box
				borderStyle="round"
				borderColor={
					theme.border as
						| 'gray'
						| 'white'
						| 'green'
						| 'magenta'
						| 'yellow'
						| 'cyan'
						| 'blue'
						| 'red'
						| 'black'
				}
				paddingX={1}
				alignItems="center"
				position={'static'}
				bottom={0}
				width="100%"
			>
				<Text color={theme.foreground}>&gt; </Text>
				<TextInput
					key={inputInstanceKey}
					value={input}
					onChange={setInput}
					onSubmit={handleSubmit}
					placeholder="Message Buddy…"
				/>
			</Box>
		</Box>
	)
}
