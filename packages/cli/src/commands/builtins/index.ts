import type {CliCommand} from '../types.js'
import {bootCommand} from './boot.js'
import {buddyCommands} from './buddy.js'
import {clearCommand} from './clear.js'
import {configCommand} from './config.js'
import {exitCommand} from './exit.js'
import {helpCommand} from './help.js'
import {themeCommand} from './theme.js'

export const builtinCommands: CliCommand[] = [
	helpCommand,
	clearCommand,
	exitCommand,
	themeCommand,
	bootCommand,
	configCommand,
	...buddyCommands,
]
