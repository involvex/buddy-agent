import type {ThemeName} from '../themes.js'
import type {CliConfig} from '../config.js'

export type CliCommandScope = 'local' | 'passthrough'
export type CliMessageRole = 'user' | 'buddy'

export interface CliCommandMessage {
	role: CliMessageRole
	text: string
}

export interface CliCommandContext {
	readonly args: string
	readonly commandName: string
	readonly rawInput: string
	readonly config: CliConfig
	readonly themeName: ThemeName
	readonly setTheme: (theme: ThemeName) => void
	addMessage: (message: CliCommandMessage) => void
	clearMessages: () => void
	clearScreen: () => void
	exit: () => void
	getHelpText: () => string
}

export type CliCommandResult =
	| void
	| {type: 'handled'}
	| {type: 'send'; text: string}

export interface CliCommand {
	name: string
	aliases?: string[]
	description: string
	usage?: string
	scope: CliCommandScope
	hidden?: boolean
	execute?: (
		context: CliCommandContext,
	) => CliCommandResult | Promise<CliCommandResult>
}

export interface RegisteredCliCommand extends CliCommand {
	readonly name: string
	readonly aliases: string[]
	readonly source: 'builtin' | 'external'
	readonly origin: string
}
