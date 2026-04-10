import type {CliCommandScope, RegisteredCliCommand} from './types.js'

const COMMAND_TOKEN_RE = /^\/([^\s]+)/

export function normalizeCommandName(name: string): string {
	return name.trim().replace(/^\/+/, '').toLowerCase()
}

function displayCommandUsage(command: RegisteredCliCommand): string {
	const usage = command.usage?.trim() || `/${command.name}`
	if (command.aliases.length === 0) return usage

	const aliases = command.aliases.map(alias => `/${alias}`).join(', ')
	return `${usage} (${aliases})`
}

function formatSection(
	title: string,
	commands: readonly RegisteredCliCommand[],
): string[] {
	if (commands.length === 0) return [title, '  (none)']

	const formatted = commands.map(command => ({
		label: displayCommandUsage(command),
		description: command.description,
	}))
	const width = formatted.reduce(
		(max, command) => Math.max(max, command.label.length),
		0,
	)

	return [
		title,
		...formatted.map(
			command => `  ${command.label.padEnd(width)}  ${command.description}`,
		),
	]
}

function getSharedPrefix(values: readonly string[]): string {
	if (values.length === 0) return ''

	let prefix = values[0] ?? ''
	for (const value of values.slice(1)) {
		let index = 0
		while (
			index < prefix.length &&
			index < value.length &&
			prefix[index] === value[index]
		) {
			index++
		}
		prefix = prefix.slice(0, index)
		if (!prefix) return ''
	}

	return prefix
}

export class CommandRegistry {
	private readonly commandMap = new Map<string, RegisteredCliCommand>()

	constructor(private readonly commands: readonly RegisteredCliCommand[]) {
		for (const command of commands) {
			this.commandMap.set(normalizeCommandName(command.name), command)
			for (const alias of command.aliases) {
				this.commandMap.set(normalizeCommandName(alias), command)
			}
		}
	}

	resolve(text: string): RegisteredCliCommand | null {
		const match = COMMAND_TOKEN_RE.exec(text.trim())
		if (!match) return null

		const token = match[1]
		if (!token) return null

		return this.commandMap.get(normalizeCommandName(token)) ?? null
	}

	list(scope?: CliCommandScope): readonly RegisteredCliCommand[] {
		return this.commands.filter(command => {
			if (command.hidden) return false
			return scope ? command.scope === scope : true
		})
	}

	matchPrefix(
		prefix: string,
		scope?: CliCommandScope,
	): readonly RegisteredCliCommand[] {
		const normalizedPrefix = normalizeCommandName(prefix)

		return this.list(scope).filter(
			command =>
				normalizedPrefix.length === 0 ||
				command.name.startsWith(normalizedPrefix),
		)
	}

	getSharedPrefix(commands: readonly RegisteredCliCommand[]): string {
		return getSharedPrefix(commands.map(command => command.name))
	}

	completePrefix(prefix: string, scope?: CliCommandScope): string | null {
		const normalizedPrefix = normalizeCommandName(prefix)
		const matches = this.matchPrefix(normalizedPrefix, scope)
		if (matches.length === 0) return null

		if (matches.length === 1) {
			const command = matches[0]
			return command ? `/${command.name} ` : null
		}

		const sharedPrefix = this.getSharedPrefix(matches)
		if (sharedPrefix.length <= normalizedPrefix.length) return null

		return `/${sharedPrefix}`
	}

	getHelpText(): string {
		return [
			...formatSection('Available local commands:', this.list('local')),
			'',
			...formatSection(
				'Slash commands passed to Buddy:',
				this.list('passthrough'),
			),
			'',
			'Unknown slash commands are also forwarded to Buddy.',
		].join('\n')
	}
}
