import clear from 'clear'
import {Box, Text, useApp, useInput} from 'ink'
import TextInput from 'ink-text-input'
import {type ReactElement, useCallback, useEffect, useState} from 'react'
import {
	BuddyClient,
	type ChatMessage,
	type ConnectionStatus,
	type TelegramMessage,
	type TelegramSyncStatus,
} from './client.js'
import {
	type CommandRegistry,
	type RegisteredCliCommand,
} from './commands/index.js'
import {Hud} from './components/hud.js'
import {type CliConfig} from './config.js'
import {expandFileReferences} from './file-resolver.js'
import {loadTheme} from './theme-config.js'
import {getTheme, type Theme, type ThemeName} from './themes.js'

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

interface CommandPaletteProps {
	theme: Theme
	search: string
	commands: readonly RegisteredCliCommand[]
	selectedIndex: number
}

function CommandPalette({
	theme,
	search,
	commands,
	selectedIndex,
}: CommandPaletteProps): ReactElement {
	return (
		<Box
			flexDirection="column"
			borderStyle="double"
			borderColor={theme.accent as any}
			paddingX={1}
			position="absolute"
			marginTop={5}
			marginLeft={10}
			width={50}
		>
			<Box marginBottom={1}>
				<Text
					color={theme.accent}
					bold
				>
					{' '}
					COMMAND PALETTE{' '}
				</Text>
			</Box>
			<Box marginBottom={1}>
				<Text color={theme.foreground}>Search: </Text>
				<Text
					color={theme.accent}
					bold
				>
					{search}
				</Text>
				<Text
					color={theme.foreground}
					dimColor
				>
					_
				</Text>
			</Box>
			<Box flexDirection="column">
				{commands.length === 0 ? (
					<Text
						color={theme.foreground}
						dimColor
					>
						No commands found
					</Text>
				) : (
					commands.slice(0, 8).map((cmd, idx) => (
						<Box
							key={cmd.name}
							paddingX={1}
							backgroundColor={
								idx === selectedIndex ? (theme.accent as any) : undefined
							}
						>
							<Text color={idx === selectedIndex ? 'black' : theme.foreground}>
								/{cmd.name}
							</Text>
							<Box marginLeft={2}>
								<Text
									color={idx === selectedIndex ? 'black' : theme.foreground}
									dimColor={idx !== selectedIndex}
								>
									{cmd.description}
								</Text>
							</Box>
						</Box>
					))
				)}
			</Box>
		</Box>
	)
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

	// --- New State for TUI Improvements ---
	const [isMenuOpen, setIsMenuOpen] = useState(false)
	const [menuSearch, setMenuSearch] = useState('')
	const [menuIndex, setMenuIndex] = useState(0)
	const [scrollOffset, setScrollOffset] = useState(0)
	const [focusedElement, setFocusedElement] = useState<
		'input' | 'messages' | 'sidebar'
	>('input')
	// ---------------------------------------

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

	// Filtered commands for the Ctrl+P menu
	const menuCommands = commandRegistry
		.list()
		.filter(
			cmd =>
				!menuSearch ||
				cmd.name.includes(menuSearch) ||
				cmd.description.toLowerCase().includes(menuSearch.toLowerCase()),
		)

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

	useInput((inputStr, key) => {
		// --- Ctrl+P: Toggle Menu ---
		if (key.ctrl && inputStr === 'p') {
			setIsMenuOpen(prev => !prev)
			setMenuSearch('')
			setMenuIndex(0)
			return
		}

		// --- Ctrl+L: Clear Screen/History ---
		if (key.ctrl && inputStr === 'l') {
			clear()
			setMessages([])
			return
		}

		// --- Escape: Close Menu ---
		if (key.escape && isMenuOpen) {
			setIsMenuOpen(false)
			return
		}

		// --- Tab: Cycle Focus ---
		if (key.tab && !isMenuOpen) {
			setFocusedElement(prev => {
				if (key.shift) {
					if (prev === 'input') return 'sidebar'
					if (prev === 'sidebar') return 'messages'
					return 'input'
				} else {
					if (prev === 'input') return 'messages'
					if (prev === 'messages') return 'sidebar'
					return 'input'
				}
			})
			return
		}

		// --- Menu Navigation ---
		if (isMenuOpen) {
			if (key.upArrow) {
				setMenuIndex(prev => (prev > 0 ? prev - 1 : menuCommands.length - 1))
				return
			}
			if (key.downArrow) {
				setMenuIndex(prev => (prev < menuCommands.length - 1 ? prev + 1 : 0))
				return
			}
			if (key.return) {
				const selected = menuCommands[menuIndex]
				if (selected) {
					setIsMenuOpen(false)
					void runLocalCommand(selected, `/${selected.name}`)
				}
				return
			}
			// When menu is open, capture typing for search
			if (inputStr && !key.ctrl && !key.meta) {
				setMenuSearch(prev =>
					key.backspace || key.delete ? prev.slice(0, -1) : prev + inputStr,
				)
				setMenuIndex(0)
				return
			}
			return
		}

		// --- Message Scrolling ---
		if (focusedElement === 'messages') {
			if (key.pageUp || key.upArrow) {
				setScrollOffset(prev => prev + 1)
				return
			}
			if (key.pageDown || key.downArrow) {
				setScrollOffset(prev => Math.max(0, prev - 1))
				return
			}
		}

		// Existing handlers (Input history & Tab completion)
		if (focusedElement === 'input') {
			if (key.tab && commandQuery !== null) {
				const completion = commandRegistry.completePrefix(commandQuery)
				if (completion) {
					setInput(completion)
					setInputInstanceKey(currentKey => currentKey + 1)
					return
				}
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
		}

		if (key.ctrl && key.escape) {
			handleExit()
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

			// Expand @ file references
			const {expandedText, warnings} = expandFileReferences(
				text,
				config.maxFileSize,
			)

			// Show warnings for failed files
			for (const warning of warnings) {
				addMessage('buddy', `⚠️ ${warning}`)
			}

			addMessage('user', expandedText)
			setWaiting(true)
			client.send(expandedText)
		},
		[addMessage, client, commandRegistry, runLocalCommand, config],
	)

	// Calculate visible messages with scrolling
	const pageSize = 15
	const startIdx = Math.max(0, messages.length - pageSize - scrollOffset)
	const endIdx = Math.max(0, messages.length - scrollOffset)
	const visibleMessages = messages.slice(startIdx, endIdx)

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
			{/* Command Palette Overlay */}
			{isMenuOpen && (
				<CommandPalette
					theme={theme}
					search={menuSearch}
					commands={menuCommands}
					selectedIndex={menuIndex}
				/>
			)}

			{/* Header */}
			<Box
				borderStyle="round"
				borderColor={
					(focusedElement === 'sidebar' ? theme.accent : theme.border) as any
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
			</Box>

			{/* Main Content Area: Sidebar + Messages */}
			<Box
				flexGrow={1}
				flexDirection="row"
			>
				{/* Sidebar */}
				<Box
					flexDirection="column"
					width={25}
					borderStyle="round"
					borderColor={
						(focusedElement === 'sidebar' ? theme.accent : theme.border) as any
					}
					paddingX={1}
				>
					<Text
						color={theme.accent}
						bold
						underline
					>
						PLATFORMS
					</Text>
					<Box marginTop={1}>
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
						marginTop={1}
						flexDirection="column"
					>
						<Text
							color={theme.foreground}
							dimColor
						>
							SHORTCUTS
						</Text>
						<Text color={theme.foreground}>^P Menu</Text>
						<Text color={theme.foreground}>^L Clear</Text>
						<Text color={theme.foreground}>TAB Focus</Text>
					</Box>
				</Box>

				{/* Message Area */}
				<Box
					flexDirection="column"
					paddingX={2}
					paddingY={1}
					flexGrow={1}
					borderStyle="round"
					borderColor={
						(focusedElement === 'messages' ? theme.accent : theme.border) as any
					}
				>
					{scrollOffset > 0 && (
						<Box
							justifyContent="center"
							marginBottom={1}
						>
							<Text
								color={theme.accent}
								bold
								inverse
							>
								{' '}
								↑ SCROLLING BACK ({scrollOffset} msgs) ↑{' '}
							</Text>
						</Box>
					)}

					{visibleMessages.length === 0 && scrollOffset === 0 && (
						<Text
							color={theme.foreground}
							dimColor
						>
							Type a message to start chatting. Use ^P for command menu.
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
								color={
									message.role === 'user' ? theme.userText : theme.buddyText
								}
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

			{/* Input Bar */}
			<Box
				borderStyle="round"
				borderColor={
					(focusedElement === 'input' ? theme.accent : theme.border) as any
				}
				paddingX={1}
				alignItems="center"
				width="100%"
			>
				<Text color={theme.foreground}>
					{focusedElement === 'input' ? '> ' : '  '}
				</Text>
				<TextInput
					key={inputInstanceKey}
					value={input}
					onChange={focusedElement === 'input' ? setInput : () => {}}
					onSubmit={focusedElement === 'input' ? handleSubmit : () => {}}
					placeholder={
						focusedElement === 'input' ? 'Message Buddy…' : 'Tab to focus input'
					}
					focus={focusedElement === 'input'}
				/>
			</Box>
		</Box>
	)
}
