/**
 * Register Telegram bot commands (setMyCommands).
 * Run once (or whenever commands change):
 *
 *   TELEGRAM_BOT_TOKEN=... bun run packages/worker/scripts/register-telegram-commands.ts
 */

import {TELEGRAM_BOT_COMMANDS} from '@buddy/platforms'

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN

if (!BOT_TOKEN) {
	console.error('❌  Missing required env var: TELEGRAM_BOT_TOKEN')
	process.exit(1)
}

async function register(): Promise<void> {
	const url = `https://api.telegram.org/bot${BOT_TOKEN}/setMyCommands`

	console.log(`Registering ${TELEGRAM_BOT_COMMANDS.length} Telegram commands…`)

	const response = await fetch(url, {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify({commands: TELEGRAM_BOT_COMMANDS}),
	})

	const body = (await response.json()) as {ok?: boolean; description?: string}

	if (!response.ok || !body.ok) {
		console.error(
			`❌  Telegram API error ${response.status}: ${body.description ?? 'unknown'}`,
		)
		process.exit(1)
	}

	console.log(
		`✅  Registered ${TELEGRAM_BOT_COMMANDS.length} commands successfully.`,
	)
	for (const cmd of TELEGRAM_BOT_COMMANDS) {
		console.log(`    /${cmd.command}  — ${cmd.description}`)
	}
}

register().catch((err: unknown) => {
	console.error('Fatal:', err)
	process.exit(1)
})
