#!/usr/bin/env bun
import {loadCommandRegistry} from './commands/index.js'
import {loadConfig} from './config.js'
import {createElement} from 'react'
import {App} from './tui.js'
import {render} from 'ink'
import clear from 'clear'
const config = loadConfig(process.argv.slice(2))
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
) // clear the console after any initial logs from loading commands
