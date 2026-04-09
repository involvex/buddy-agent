import type { IncomingMessage, ProviderResponse } from "@buddy/shared";
import { logger } from "@buddy/shared";
import type { PlatformAdapter } from "../types.js";

// ─── Meta WhatsApp Cloud API payload shape (minimal) ─────────────────────

interface WATextMessage {
  id: string;
  from: string;          // sender phone number
  timestamp: string;
  type: "text";
  text: { body: string };
}

interface WAValue {
  object?: string;
  messaging_product: string;
  metadata: { phone_number_id: string; display_phone_number: string };
  contacts?: { profile: { name: string }; wa_id: string }[];
  messages?: WATextMessage[];
}

interface WAChange {
  value: WAValue;
  field: string;
}

interface WAEntry {
  id: string;
  changes: WAChange[];
}

interface WAWebhookBody {
  object: string;
  entry: WAEntry[];
}

// ─── Adapter ───────────────────────────────────────────────────────────────

export class WhatsAppAdapter implements PlatformAdapter {
  readonly platform = "whatsapp";

  constructor(private readonly accessToken: string) {}

  parseIncoming(payload: unknown): IncomingMessage | null {
    const body = payload as WAWebhookBody;
    if (body.object !== "whatsapp_business_account") return null;

    const entry = body.entry[0] as WAEntry | undefined;
    const change = entry?.changes[0];
    const value = change?.value;
    if (!value) return null;
    const msg = value.messages?.[0];
    if (msg?.type !== "text") return null;

    const phoneNumberId = value.metadata.phone_number_id;
    const displayName = value.contacts?.[0]?.profile.name;

    return {
      platform: "whatsapp",
      userId: msg.from,
      chatId: msg.from,
      text: msg.text.body,
      messageId: msg.id,
      timestamp: parseInt(msg.timestamp, 10) * 1000,
      displayName,
      meta: {
        phoneNumberId,
      },
      raw: payload,
    };
  }

  async sendReply(msg: IncomingMessage, response: ProviderResponse | string): Promise<void> {
    const text = typeof response === "string" ? response : response.content;
    const phoneNumberId = msg.meta?.phoneNumberId;

    if (!phoneNumberId) {
      logger.error("WhatsApp sendReply: missing phoneNumberId in meta");
      return;
    }

    const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.accessToken}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: msg.chatId,
        type: "text",
        text: { body: text },
      }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => res.statusText);
      logger.error("WhatsApp send failed", { status: res.status, err });
    }
  }
}
