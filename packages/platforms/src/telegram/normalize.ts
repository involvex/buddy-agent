/**
 * Normalize Telegram slash-command text for agent dispatch.
 * Strips @BotUsername suffix from the command token.
 */
export function normalizeTelegramCommand(
	text: string,
	botUsername?: string,
): string {
	const trimmed = text.trim()
	if (!trimmed.startsWith('/')) return trimmed

	const spaceIdx = trimmed.indexOf(' ')
	const commandPart = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)
	const args = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx)

	let cmd = commandPart.slice(1) // remove leading /
	const atIdx = cmd.indexOf('@')
	if (atIdx !== -1) {
		const suffix = cmd.slice(atIdx + 1).toLowerCase()
		if (!botUsername || suffix === botUsername.toLowerCase()) {
			cmd = cmd.slice(0, atIdx)
		}
	}

	return `/${cmd.toLowerCase()}${args}`
}
