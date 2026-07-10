/**
 * Register Discord slash commands for Buddy Agent.
 * Run once (or whenever commands change):
 *
 *   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... bun run packages/worker/scripts/register-discord-commands.ts
 *
 * Or after setting secrets:
 *   bunx wrangler secret get DISCORD_APP_ID   (to verify the value)
 *   DISCORD_APP_ID=<id> DISCORD_BOT_TOKEN=<token> bun run packages/worker/scripts/register-discord-commands.ts
 */

const APP_ID = process.env.DISCORD_APP_ID
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN

if (!APP_ID || !BOT_TOKEN) {
	console.error(
		'❌  Missing required env vars: DISCORD_APP_ID, DISCORD_BOT_TOKEN',
	)
	process.exit(1)
}

// Option type constants (Discord API)
const STRING = 3

interface CommandOption {
	name: string
	description: string
	type: number
	required?: boolean
	choices?: {name: string; value: string}[]
}

interface Command {
	name: string
	description: string
	options?: CommandOption[]
}

const commands: Command[] = [
	{
		name: 'ask',
		description:
			'Ask Buddy anything — general questions, factual lookups, quick answers',
		options: [
			{
				name: 'question',
				description: 'Your question',
				type: STRING,
				required: true,
			},
		],
	},
	{
		name: 'code',
		description:
			'Get coding help — debugging, generation, code review, architecture',
		options: [
			{
				name: 'task',
				description: 'Describe your coding task',
				type: STRING,
				required: true,
			},
		],
	},
	{
		name: 'analyze',
		description:
			'Deep analysis — long documents, strategic planning, complex reasoning',
		options: [
			{
				name: 'content',
				description: 'What to analyze',
				type: STRING,
				required: true,
			},
		],
	},
	{
		name: 'write',
		description: 'Writing help — emails, docs, essays, creative writing',
		options: [
			{
				name: 'request',
				description: 'What to write',
				type: STRING,
				required: true,
			},
		],
	},
	{
		name: 'remind',
		description:
			"Set a reminder — e.g. 'review PRs in 2 hours' or 'call Alice tomorrow at 09:00'",
		options: [
			{
				name: 'reminder',
				description: 'What and when',
				type: STRING,
				required: true,
			},
		],
	},
	{
		name: 'remember',
		description: 'Explicitly store a fact in your memory',
		options: [
			{
				name: 'fact',
				description: "Fact to remember e.g. 'I switched to iPhone 15 Pro'",
				type: STRING,
				required: true,
			},
		],
	},
	{
		name: 'forget',
		description: 'Delete memories — by topic or all',
		options: [
			{
				name: 'topic',
				description: "Topic to forget, or 'all' to wipe everything",
				type: STRING,
				required: false,
			},
		],
	},
	{
		name: 'memory',
		description: 'List your recent stored memories',
	},
	{
		name: 'stats',
		description: 'View your AI usage statistics per provider',
	},
	{
		name: 'search',
		description: 'Run a live web search from Discord',
		options: [
			{
				name: 'query',
				description: 'Search query',
				type: STRING,
				required: true,
			},
		],
	},
	{
		name: 'timezone',
		description: 'Show or set your timezone',
		options: [
			{
				name: 'zone',
				description: 'Optional IANA timezone like Europe/London',
				type: STRING,
				required: false,
			},
		],
	},
	{
		name: 'budget',
		description: 'Set cost preference — tight (cheap models) or normal',
		options: [
			{
				name: 'mode',
				description: 'Budget mode',
				type: STRING,
				required: true,
				choices: [
					{name: 'tight (prefer free/cheap models)', value: 'tight'},
					{name: 'normal', value: 'normal'},
				],
			},
		],
	},
	{
		name: 'quality',
		description: 'Set quality preference — max (best models) or normal',
		options: [
			{
				name: 'mode',
				description: 'Quality mode',
				type: STRING,
				required: true,
				choices: [
					{name: 'max (always use best model)', value: 'max'},
					{name: 'normal', value: 'normal'},
				],
			},
		],
	},
	{
		name: 'use',
		description: 'Force a specific AI provider for this session',
		options: [
			{
				name: 'provider',
				description: 'Which provider to use',
				type: STRING,
				required: true,
				choices: [
					{name: 'kilo (kilo-auto/free)', value: 'kilo'},
					{name: 'gemini (gemini-3-flash-preview)', value: 'gemini'},
					{
						name: 'copilot (GitHub Copilot — gpt-4o / claude)',
						value: 'copilot',
					},
					{name: 'opencode (OpenCode)', value: 'opencode'},
					{name: 'nvidia (NVIDIA NIM)', value: 'nvidia'},
				],
			},
		],
	},
	{
		name: 'link',
		description:
			'Link another platform identity to share memory with your current account',
		options: [
			{
				name: 'identity',
				description: 'e.g. telegram:123456789 or slack:U01234567',
				type: STRING,
				required: true,
			},
		],
	},
	{
		name: 'ping',
		description: 'Check if the bot is responsive',
	},
	{
		name: 'help',
		description: 'Show this help message',
		options: [
			{
				name: 'command',
				description: 'Command to get help for',
				type: STRING,
				required: false,
			},
		],
	},
]

async function register(): Promise<void> {
	const url = `https://discord.com/api/v10/applications/${APP_ID}/commands`

	console.log(
		`Registering ${commands.length} slash commands for app ${APP_ID}…`,
	)

	const response = await fetch(url, {
		method: 'PUT',
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bot ${BOT_TOKEN}`,
		},
		body: JSON.stringify(commands),
	})

	if (!response.ok) {
		const body = await response.text()
		console.error(`❌  Discord API error ${response.status}:\n${body}`)
		process.exit(1)
	}

	const result = (await response.json()) as unknown[]
	console.log(`✅  Registered ${result.length} slash commands successfully.`)
	for (const cmd of result as {name: string; id: string}[]) {
		console.log(`    /${cmd.name}  (id: ${cmd.id})`)
	}
}

register().catch((err: unknown) => {
	console.error('Fatal:', err)
	process.exit(1)
})
