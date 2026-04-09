import type { IncomingMessage, ProviderResponse } from "@buddy/shared";
import { logger } from "@buddy/shared";
import type { PlatformAdapter } from "../types.js";

// ─── Telegram update shape (minimal) ───────────────────────────────────────

interface TelegramUser {
  id: number;
  first_name?: string;
  username?: string;
}

interface TelegramChat {
  id: number;
}

interface TelegramMessagePayload {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
  date: number;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessagePayload;
}

// ─── Adapter ───────────────────────────────────────────────────────────────

export class TelegramAdapter implements PlatformAdapter {
  readonly platform = "telegram";

  constructor(private readonly botToken: string) {}

  parseIncoming(payload: unknown): IncomingMessage | null {
    const update = payload as TelegramUpdate;
    const msg = update?.message;
    if (!msg?.text || !msg.from) return null;

    return {
      platform: "telegram",
      userId: String(msg.from.id),
      chatId: String(msg.chat.id),
      text: msg.text,
      messageId: String(msg.message_id),
      timestamp: msg.date * 1000,
      displayName: msg.from.first_name,
      raw: update,
    };
  }

  async sendReply(msg: IncomingMessage, response: ProviderResponse | string): Promise<void> {
    const text = typeof response === "string" ? response : response.content;
    const payload = {
      chat_id: msg.chatId,
      text,
      parse_mode: "HTML",
    };

    const res = await fetch(
      `https://api.telegram.org/bot${this.botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );

    if (!res.ok) {
      const err = await res.text().catch(() => res.statusText);
      logger.error("Telegram sendMessage failed", { status: res.status, err });
    }
  }
}
