import type {CliCommand} from '../types.js'

export const clearCommand: CliCommand = {
	name: 'clear',
	description: 'Clear message history',
	scope: 'local',
	usage: '/clear',
	execute: ({clearMessages, clearScreen}) => {
		clearScreen()
		clearMessages()
	},
}
