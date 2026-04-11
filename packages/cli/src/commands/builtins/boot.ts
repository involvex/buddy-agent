import type {MessageHandler, StatusHandler} from '../../client.js'
import type {CliCommand} from '../types.js'

export const bootCommand: CliCommand = {
	name: 'boot',
	description: 'Sync Telegram messages for a workspace',
	usage: '/boot [workspace]',
	scope: 'local',
	execute: async ({args, addMessage}) => {
		const workspaceId = args || undefined
		const {loadConfig} = await import('../../config.js')
		const {BuddyClient} = await import('../../client.js')

		const config = loadConfig(process.argv)

		const onMessage: MessageHandler = () => {
			// no-op - not used in boot
		}
		const onStatus: StatusHandler = () => {
			// no-op - not used in boot
		}

		const client = new BuddyClient({
			workerUrl: config.workerUrl,
			userId: config.userId,
			secret: config.secret,
			onMessage,
			onStatus,
		})

		try {
			client.bootTelegram(workspaceId)
			addMessage({
				role: 'buddy',
				text: `Telegram sync active for "${workspaceId ?? 'default'}"`,
			})
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err)
			addMessage({
				role: 'buddy',
				text: `Boot failed: ${msg}`,
			})
		}
	},
}
