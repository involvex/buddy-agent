import type {CliCommand} from '../types.js'

export const exitCommand: CliCommand = {
	name: 'exit',
	aliases: ['quit'],
	description: 'Disconnect and exit',
	scope: 'local',
	usage: '/exit',
	execute: ({exit}) => {
		exit()
	},
}
