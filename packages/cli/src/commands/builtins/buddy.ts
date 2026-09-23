import type {CliCommand} from '../types.js'

const BUDDY_HEALTHCHECK_URL = 'https://buddy-agent.involvex.workers.dev/health'

function toErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

export const buddyCommands: CliCommand[] = [
	{
		name: 'new',
		description: 'Start a fresh conversation',
		scope: 'passthrough',
		usage: '/new',
	},
	{
		name: 'provider',
		description: 'Show or set AI provider',
		scope: 'passthrough',
		usage: '/provider [provider]',
	},
	{
		name: 'model',
		description: 'Show or set model for current provider',
		scope: 'passthrough',
		usage: '/model [model]',
	},
	{
		name: 'models',
		description: 'Fetch live model list from worker /api/models',
		scope: 'local',
		usage: '/models [provider]',
		async execute({args, addMessage, config}) {
			const provider = args.trim().toLowerCase() || undefined
			const path = provider
				? `/api/models/${encodeURIComponent(provider)}`
				: '/api/models'
			const url = `${config.workerUrl.replace(/\/$/, '')}${path}`
			try {
				const response = await fetch(url, {
					headers: {
						Accept: 'application/json',
						'x-cli-secret': config.secret,
					},
					signal: AbortSignal.timeout(15000),
				})
				if (!response.ok) {
					addMessage({
						role: 'buddy',
						text: `Model fetch failed: HTTP ${response.status}`,
					})
					return
				}
				const data = (await response.json()) as
					| {
							providers?: {
								provider: string
								models: string[]
								source: string
							}[]
					  }
					| {provider: string; models: string[]; source: string}

				if ('providers' in data && Array.isArray(data.providers)) {
					const lines = data.providers.map(p => {
						const sample = p.models.slice(0, 8).join(', ')
						const more = p.models.length > 8 ? ` (+${p.models.length - 8})` : ''
						return `◆ ${p.provider} [${p.source}]: ${sample}${more}`
					})
					addMessage({
						role: 'buddy',
						text: `Models (live):\n${lines.join('\n')}`,
					})
					return
				}

				if ('models' in data && Array.isArray(data.models)) {
					addMessage({
						role: 'buddy',
						text: `Models for ${data.provider} [${data.source}]:\n${data.models.join(', ')}`,
					})
					return
				}

				addMessage({role: 'buddy', text: 'Unexpected /api/models response.'})
			} catch (error) {
				addMessage({
					role: 'buddy',
					text: `Model fetch error: ${toErrorMessage(error)}`,
				})
			}
		},
	},
	{
		name: 'use',
		description: 'Switch AI provider (kilo, gemini, copilot, opencode, nvidia)',
		scope: 'passthrough',
		usage: '/use <provider>',
	},
	{
		name: 'quality',
		description: 'Set quality preference (max or normal)',
		scope: 'passthrough',
		usage: '/quality max|normal',
	},
	{
		name: 'budget',
		description: 'Set cost preference (tight or normal)',
		scope: 'passthrough',
		usage: '/budget tight|normal',
	},
	{
		name: 'memory',
		description: 'Show remembered facts',
		scope: 'passthrough',
		usage: '/memory',
	},
	{
		name: 'remember',
		description: 'Store a fact in memory',
		scope: 'passthrough',
		usage: '/remember <fact>',
	},
	{
		name: 'forget',
		description: 'Forget a topic or clear all memories',
		scope: 'passthrough',
		usage: '/forget <topic|all>',
	},
	{
		name: 'stats',
		description: 'Show usage statistics',
		scope: 'passthrough',
		usage: '/stats',
	},
	{
		name: 'remind',
		description: 'Set a reminder',
		scope: 'passthrough',
		usage: '/remind <when> <message>',
	},
	{
		name: 'search',
		description: 'Run a live web search',
		scope: 'passthrough',
		usage: '/search <query>',
	},
	{
		name: 'timezone',
		description: 'Show or set your timezone',
		scope: 'passthrough',
		usage: '/timezone [IANA zone]',
	},
	{
		name: 'link',
		description: 'Link another platform identity',
		scope: 'passthrough',
		usage: '/link <platform>:<userId>',
	},
	{
		name: 'ping',
		description: 'Check connectivity to buddy-agent.involvex.workers.dev',
		scope: 'local',
		usage: '/ping',
		async execute({args, addMessage}) {
			if (args) {
				addMessage({
					role: 'buddy',
					text: 'Usage: /ping',
				})
				return
			}

			const startedAt = Date.now()

			try {
				const response = await fetch(BUDDY_HEALTHCHECK_URL, {
					headers: {Accept: 'application/json'},
					signal: AbortSignal.timeout(5000),
				})
				const elapsedMs = Date.now() - startedAt
				if (!response.ok) {
					addMessage({
						role: 'buddy',
						text: `Connectivity check failed with HTTP ${response.status} after ${elapsedMs}ms.`,
					})
					return
				}

				let serverTime = ''

				const payload = await response.json()
				if (typeof payload === 'object' && payload !== null) {
					const ts = 'ts' in payload ? payload.ts : undefined
					if (typeof ts === 'number') {
						serverTime = ` Server time: ${new Date(ts).toLocaleString()}.`
					}
				}

				addMessage({
					role: 'buddy',
					text: `Connectivity OK in ${elapsedMs}ms.${serverTime}`,
				})
			} catch (error) {
				addMessage({
					role: 'buddy',
					text: `Connectivity check failed: ${toErrorMessage(error)}`,
				})
			}
		},
	},
]
