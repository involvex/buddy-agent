import {existsSync, readdirSync} from 'node:fs'
import {extname, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

import {CommandRegistry, normalizeCommandName} from './registry.js'
import type {RegisteredCliCommand} from './types.js'
import {builtinCommands} from './builtins/index.js'

const SUPPORTED_EXTENSIONS = new Set([
	'.ts',
	'.tsx',
	'.js',
	'.jsx',
	'.mjs',
	'.mts',
	'.cjs',
	'.cts',
])

interface CommandModuleShape {
	default?: unknown
	command?: unknown
	commands?: unknown
}

function toErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

function validateCommand(
	command: unknown,
	source: 'builtin' | 'external',
	origin: string,
): RegisteredCliCommand {
	if (typeof command !== 'object' || command === null) {
		throw new Error('Command definition must be an object.')
	}

	const candidate = command as {
		name?: unknown
		aliases?: unknown
		description?: unknown
		usage?: unknown
		scope?: unknown
		hidden?: unknown
		execute?: unknown
	}

	const name =
		typeof candidate.name === 'string'
			? normalizeCommandName(candidate.name)
			: ''
	if (!name) {
		throw new Error('Command name is required.')
	}

	const description =
		typeof candidate.description === 'string'
			? candidate.description.trim()
			: ''
	if (!description) {
		throw new Error(`Command "/${name}" is missing a description.`)
	}

	const scope = candidate.scope
	if (scope !== 'local' && scope !== 'passthrough') {
		throw new Error(
			`Command "/${name}" must use scope "local" or "passthrough".`,
		)
	}

	const rawAliases = Array.isArray(candidate.aliases) ? candidate.aliases : []
	const aliases = [
		...new Set(rawAliases.filter(alias => typeof alias === 'string')),
	]
		.map(alias => normalizeCommandName(alias))
		.filter(Boolean)
		.filter(alias => alias !== name)
	const usage =
		typeof candidate.usage === 'string'
			? candidate.usage.trim() || undefined
			: undefined
	const hidden = candidate.hidden === true
	const execute =
		typeof candidate.execute === 'function'
			? (candidate.execute as RegisteredCliCommand['execute'])
			: undefined

	if (scope === 'local' && typeof candidate.execute !== 'function') {
		throw new Error(`Local command "/${name}" must define execute(context).`)
	}

	return {
		name,
		aliases,
		description,
		scope,
		usage,
		hidden,
		execute,
		source,
		origin,
	}
}

function extractCommands(moduleShape: CommandModuleShape): unknown[] {
	const commands: unknown[] = []

	const candidates = [
		moduleShape.command,
		moduleShape.commands,
		moduleShape.default,
	]
	for (const candidate of candidates) {
		if (!candidate) continue
		if (Array.isArray(candidate)) {
			for (const entry of candidate) {
				commands.push(entry)
			}
			continue
		}

		commands.push(candidate)
	}

	return commands
}

function registerCommand(
	commands: RegisteredCliCommand[],
	seenKeys: Map<string, string>,
	command: RegisteredCliCommand,
	warnings: string[],
): void {
	const keys = [command.name, ...command.aliases]
	const duplicate = keys.find(key => seenKeys.has(key))
	if (duplicate) {
		const owner = seenKeys.get(duplicate) ?? 'another command'
		warnings.push(
			`Skipping command "/${command.name}" from ${command.origin}: "/${duplicate}" is already provided by ${owner}.`,
		)
		return
	}

	for (const key of keys) {
		seenKeys.set(key, command.origin)
	}
	commands.push(command)
}

export async function loadCommandRegistry(
	commandDirectories: readonly string[],
): Promise<{registry: CommandRegistry; warnings: string[]}> {
	const commands: RegisteredCliCommand[] = []
	const warnings: string[] = []
	const seenKeys = new Map<string, string>()

	for (const command of builtinCommands) {
		registerCommand(
			commands,
			seenKeys,
			validateCommand(command, 'builtin', `builtin:/${command.name}`),
			warnings,
		)
	}

	const uniqueDirectories = [
		...new Set(commandDirectories.map(directory => resolve(directory))),
	]
	for (const directory of uniqueDirectories) {
		if (!existsSync(directory)) continue

		const entries = readdirSync(directory, {withFileTypes: true})
			.filter(entry => entry.isFile())
			.filter(entry =>
				SUPPORTED_EXTENSIONS.has(extname(entry.name).toLowerCase()),
			)
			.sort((left, right) => left.name.localeCompare(right.name))

		for (const entry of entries) {
			const filePath = resolve(directory, entry.name)
			try {
				const moduleShape = (await import(
					pathToFileURL(filePath).href
				)) as CommandModuleShape
				const extractedCommands = extractCommands(moduleShape)

				if (extractedCommands.length === 0) {
					warnings.push(
						`Skipping ${filePath}: export "command", "commands", or a default command definition.`,
					)
					continue
				}

				for (const command of extractedCommands) {
					try {
						registerCommand(
							commands,
							seenKeys,
							validateCommand(command, 'external', filePath),
							warnings,
						)
					} catch (error) {
						warnings.push(`Skipping ${filePath}: ${toErrorMessage(error)}`)
					}
				}
			} catch (error) {
				warnings.push(`Failed to load ${filePath}: ${toErrorMessage(error)}`)
			}
		}
	}

	return {registry: new CommandRegistry(commands), warnings}
}
