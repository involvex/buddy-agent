#!/usr/bin/env bun
import clear from 'clear'
import {render} from 'ink'
import {createElement} from 'react'
import {loadCommandRegistry} from './commands/index.js'
import {loadConfig} from './config.js'
import {App} from './tui.js'
import {runUiCommand} from './ui.js'

const argv = process.argv.slice(2)
if (argv[0] === 'ui') {
	await runUiCommand(argv.slice(1))
	process.exit(0)
}

const config = loadConfig(argv)
const commandDirectories: readonly string[] = config.commandDirectories
const {registry, warnings} = await loadCommandRegistry(commandDirectories)
clear()
setTimeout(
	() =>
		render(
			createElement(App, {
				config,
				commandRegistry: registry,
				startupWarnings: warnings,
			}),
		),
	100,
)
