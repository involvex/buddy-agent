/**
 * Set Telegram webhook for Buddy Agent.
 * Run with:
 *   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... WORKER_URL=... bun run packages/worker/scripts/set-telegram-webhook.ts
 */

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN
const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET
const WORKER_URL = process.env.WORKER_URL || 'https://buddy-agent.involvex.workers.dev'

if (!BOT_TOKEN || !WEBHOOK_SECRET) {
	console.error(
		'❌  Missing required env vars: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET',
	)
	process.exit(1)
}

const webhookUrl = `${WORKER_URL.replace(/\/$/, '')}/webhook/telegram`

async function setWebhook(): Promise<void> {
	console.log(`Setting Telegram webhook to: ${webhookUrl}…`)

	const response = await fetch(
		`https://api.telegram.org/bot${BOT_TOKEN}/setWebhook`,
		{
			method: 'POST',
			headers: {'Content-Type': 'application/json'},
			body: JSON.stringify({
				url: webhookUrl,
				secret_token: WEBHOOK_SECRET,
				allowed_updates: ['message', 'edited_message', 'callback_query'],
			}),
		},
	)

	const result = (await response.json()) as {
		ok: boolean
		description?: string
	}

	if (result.ok) {
		console.log('✅  Telegram webhook set successfully!')
	} else {
		console.error(`❌  Failed to set webhook: ${result.description}`)
		process.exit(1)
	}

	// Verify current status
	const infoRes = await fetch(
		`https://api.telegram.org/bot${BOT_TOKEN}/getWebhookInfo`,
	)
	const info = (await infoRes.json()) as {ok: boolean; result: unknown}
	console.log('Current Webhook Info:', JSON.stringify(info.result, null, 2))
}

setWebhook().catch(err => {
	console.error('Fatal error:', err)
	process.exit(1)
})
