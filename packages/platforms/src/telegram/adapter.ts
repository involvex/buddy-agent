import type {IncomingMessage, ProviderResponse} from '@buddy/shared'
import {logger, sanitizeTelegramHtml} from '@buddy/shared'
import type {PlatformAdapter} from '../types.js'
import {normalizeTelegramCommand} from './normalize.js'

// ─── Telegram update shape (minimal) ───────────────────────────────────────

interface TelegramUser {
	id: number
	first_name?: string
	username?: string
}

interface TelegramChat {
	id: number
}

interface TelegramMessageEntity {
	type: string
	offset: number
	length: number
}

interface TelegramMessagePayload {
	message_id: number
	from?: TelegramUser
	chat: TelegramChat
	text?: string
	caption?: string
	date: number
	entities?: TelegramMessageEntity[]
}

interface TelegramUpdate {
	update_id: number
	message?: TelegramMessagePayload
	edited_message?: TelegramMessagePayload
}

// ─── Adapter ───────────────────────────────────────────────────────────────

export class TelegramAdapter implements PlatformAdapter {
	readonly platform = 'telegram'

	constructor(
		private readonly botToken: string,
		private readonly botUsername?: string,
	) {}

	parseIncoming(payload: unknown): IncomingMessage | null {
		const update = payload as TelegramUpdate
		const msg = update.message ?? update.edited_message
		if (!msg) return null

		const from = msg.from
		if (!from) return null

		const rawText = msg.text ?? msg.caption ?? ''
		if (!rawText.trim()) return null

		const text = this.extractCommandText(rawText, msg.entities)

		return {
			platform: 'telegram',
			userId: String(from.id),
			chatId: String(msg.chat.id),
			text: normalizeTelegramCommand(text, this.botUsername),
			messageId: String(msg.message_id),
			timestamp: msg.date * 1000,
			displayName: from.first_name,
			raw: update,
		}
	}

	private extractCommandText(
		rawText: string,
		entities?: TelegramMessageEntity[],
	): string {
		const botCommand = entities?.find(e => e.type === 'bot_command')
		if (botCommand?.offset !== 0) {
			return rawText
		}

		const commandToken = rawText.slice(
			botCommand.offset,
			botCommand.offset + botCommand.length,
		)
		const rest = rawText
			.slice(botCommand.offset + botCommand.length)
			.trimStart()
		return rest ? `${commandToken} ${rest}` : commandToken
	}

	async sendReply(
		msg: IncomingMessage,
		response: ProviderResponse | string,
	): Promise<void> {
		const raw = typeof response === 'string' ? response : response.content
		const safe = sanitizeTelegramHtml(raw)

		// Telegram enforces a 4096-char limit per message.
		for (let i = 0; i < safe.length; i += 4096) {
			const chunk = safe.slice(i, i + 4096)
			const res = await fetch(
				`https://api.telegram.org/bot${this.botToken}/sendMessage`,
				{
					method: 'POST',
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify({
						chat_id: msg.chatId,
						text: chunk,
						parse_mode: 'HTML',
					}),
				},
			)

			if (!res.ok) {
				const err = await res.text().catch(() => res.statusText)
				logger.error('Telegram sendMessage failed', {status: res.status, err})
			}
		}
	}
}
