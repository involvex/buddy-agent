# Implementation Plan - Fix Telegram Bot Not Responding

The Buddy Agent Telegram bot has stopped responding. Investigation reveals that the Cloudflare Worker is deployed and has the necessary secrets, but no logs appear in `wrangler tail` when messages are sent. This indicates a misconfigured Telegram webhook.

## Objective

Restore the Telegram bot's functionality by verifying and re-setting the webhook to point to the correct worker URL.

## Key Files & Context

- `packages/worker/src/index.ts`: Worker entry point handling `/webhook/telegram`.
- `packages/worker/wrangler.jsonc`: Worker configuration with secrets.
- `packages/agent/src/BuddyAgent.ts`: Durable Object handling message processing.
- Worker URL: `https://buddy-agent.involvex.workers.dev/`
- Webhook Path: `/webhook/telegram`

## Proposed Changes

### 1. Research & Verification

- [ ] Retrieve the `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` from Cloudflare secrets (requires user to provide or use a script).
- [ ] Check the current webhook status using Telegram's `getWebhookInfo` API.

### 2. Implementation Steps

- [ ] Create a temporary setup script `packages/worker/scripts/set-telegram-webhook.ts` to automate the webhook configuration.
- [ ] Run the script to set the webhook to `https://buddy-agent.involvex.workers.dev/webhook/telegram` with the correct secret token.
- [ ] Verify the health of the worker by pinging the `/health` endpoint.

### 3. Verification & Testing

- [ ] Confirm the webhook is correctly set by calling `getWebhookInfo` again.
- [ ] Send a test message to the bot and monitor `wrangler tail` for incoming requests.
- [ ] Verify that the bot responds correctly.

## Verification & Testing

1. Run `bun run packages/worker/scripts/set-telegram-webhook.ts`.
2. Send "/ping" to the Telegram bot.
3. Check `wrangler tail` logs to see the request and the response from the `BuddyAgent` DO.
