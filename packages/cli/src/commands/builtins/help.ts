import type {CliCommand} from '../types.js'

export const helpCommand: CliCommand = {
	name: 'help',
	description: 'Show this help',
	scope: 'local',
	usage: '/help',
	execute: ({addMessage, getHelpText}) => {
		addMessage({role: 'buddy', text: getHelpText()})
	},
}
