import type {CliCommand} from '../types.js'
import {configCommand} from './config.js'
import {buddyCommands} from './buddy.js'
import {themeCommand} from './theme.js'
import {clearCommand} from './clear.js'
import {helpCommand} from './help.js'
import {exitCommand} from './exit.js'
import {bootCommand} from './boot.js'

export const builtinCommands: CliCommand[] = [
	helpCommand,
	clearCommand,
	exitCommand,
	themeCommand,
	bootCommand,
	configCommand,
	...buddyCommands,
]
