import type { IncomingMessage, ProviderResponse } from "@buddy/shared";
import { logger } from "@buddy/shared";
import type { PlatformAdapter } from "../types.js";

// ─── Discord interaction shape (minimal) ──────────────────────────────────

interface DiscordUser {
  id: string;
  username: string;
  global_name?: string;
}

interface DiscordInteraction {
  type: number;         // 1=PING, 2=APPLICATION_COMMAND, 3=MESSAGE_COMPONENT
  id: string;
  token: string;
  application_id: string;
  user?: DiscordUser;
  member?: { user: DiscordUser };
  data?: {
    name?: string;
    options?: Array<{ name: string; value: string }>;
  };
  channel_id?: string;
}

// ─── Ed25519 signature verification ───────────────────────────────────────

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

export async function verifyDiscordRequest(
  publicKey: string,
  signature: string,
  timestamp: string,
  body: string,
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      hexToBytes(publicKey),
      { name: "Ed25519", namedCurve: "Ed25519" },
      false,
      ["verify"],
    );
    const encoder = new TextEncoder();
    return crypto.subtle.verify(
      "Ed25519",
      key,
      hexToBytes(signature),
      encoder.encode(timestamp + body),
    );
  } catch {
    return false;
  }
}

// ─── Adapter ───────────────────────────────────────────────────────────────

export class DiscordAdapter implements PlatformAdapter {
  readonly platform = "discord";

  constructor(
    private readonly botToken: string,
    private readonly appId: string,
  ) {}

  parseIncoming(payload: unknown): IncomingMessage | null {
    const interaction = payload as DiscordInteraction;
    // Only handle slash commands (type 2); type 1 (PING) is handled at the worker level
    if (interaction?.type !== 2) return null;

    const user = interaction.user ?? interaction.member?.user;
    if (!user) return null;

    // Extract the command text: "/ask <value>" or "/code <value>" etc.
    const option = interaction.data?.options?.[0];
    const text = option?.value ?? interaction.data?.name ?? "";
    if (!text.trim()) return null;

    return {
      platform: "discord",
      userId: user.id,
      chatId: interaction.channel_id ?? interaction.id,
      text,
      messageId: interaction.id,
      timestamp: Date.now(),
      displayName: user.global_name ?? user.username,
      meta: {
        discordToken: interaction.token,
        discordAppId: interaction.application_id,
      },
      raw: payload,
    };
  }

  async sendReply(msg: IncomingMessage, response: ProviderResponse | string): Promise<void> {
    const text = typeof response === "string" ? response : response.content;
    const token = msg.meta?.discordToken;
    const appId = msg.meta?.discordAppId;

    if (!token || !appId) {
      logger.error("Discord sendReply: missing token or appId in meta");
      return;
    }

    const url = `https://discord.com/api/v10/webhooks/${appId}/${token}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => res.statusText);
      logger.error("Discord followup failed", { status: res.status, err });
    }
  }
}
