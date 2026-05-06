import {formatBytes} from '../../file-resolver.js'
import type {CliCommand} from '../types.js'

export const configCommand: CliCommand = {
	name: 'config',
	description: 'View or modify CLI configuration',
	scope: 'local',
	usage: '/config [get|set] [key] [value]',
	execute: ({args, addMessage, config}) => {
		const parts = args.trim().split(/\s+/)
		const action = parts[0] || 'get'
		const key = parts[1]
		const value = parts[2]

		if (action === 'get') {
			if (!key) {
				addMessage({role: 'buddy', text: 'Current configuration:'})
				addMessage({
					role: 'buddy',
					text: `  maxFileSize: ${formatBytes(config.maxFileSize)}`,
				})
				addMessage({role: 'buddy', text: `  workerUrl: ${config.workerUrl}`})
				addMessage({role: 'buddy', text: `  userId: ${config.userId}`})
				addMessage({role: 'buddy', text: ''})
				addMessage({role: 'buddy', text: 'Usage: /config get [key]'})
				addMessage({
					role: 'buddy',
					text: '  Available keys: maxFileSize, workerUrl, userId',
				})
				return
			}

			switch (key) {
				case 'maxFileSize':
					addMessage({
						role: 'buddy',
						text: `maxFileSize: ${formatBytes(config.maxFileSize)}`,
					})
					break
				case 'workerUrl':
					addMessage({role: 'buddy', text: `workerUrl: ${config.workerUrl}`})
					break
				case 'userId':
					addMessage({role: 'buddy', text: `userId: ${config.userId}`})
					break
				default:
					addMessage({role: 'buddy', text: `Unknown config key: ${key}`})
					addMessage({
						role: 'buddy',
						text: 'Available keys: maxFileSize, workerUrl, userId',
					})
			}
			return
		}

		if (action === 'set') {
			if (!key || !value) {
				addMessage({role: 'buddy', text: 'Usage: /config set [key] [value]'})
				addMessage({role: 'buddy', text: '  Available keys: maxFileSize'})
				addMessage({
					role: 'buddy',
					text: '  Example: /config set maxFileSize 5242880',
				})
				return
			}

			if (key === 'maxFileSize') {
				const size = Number(value)
				if (isNaN(size) || size <= 0) {
					addMessage({
						role: 'buddy',
						text: 'Invalid size. Must be a positive number.',
					})
					return
				}
				addMessage({
					role: 'buddy',
					text: `Note: maxFileSize can only be changed via CLI argument or environment variable.`,
				})
				addMessage({role: 'buddy', text: `  CLI: --max-file-size ${size}`})
				addMessage({role: 'buddy', text: `  Env: BUDDY_MAX_FILE_SIZE=${size}`})
				addMessage({
					role: 'buddy',
					text: `  Current: ${formatBytes(config.maxFileSize)}`,
				})
				return
			}

			addMessage({role: 'buddy', text: `Cannot set ${key} at runtime.`})
			addMessage({
				role: 'buddy',
				text: 'Only maxFileSize can be changed via CLI/Env.',
			})
			return
		}

		addMessage({role: 'buddy', text: 'Usage: /config [get|set] [key] [value]'})
	},
}
