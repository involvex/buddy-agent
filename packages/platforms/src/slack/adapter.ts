import type { IncomingMessage, ProviderResponse } from "@buddy/shared";
import { logger } from "@buddy/shared";
import type { PlatformAdapter } from "../types.js";

// ─── Slack HMAC-SHA256 signature verification ─────────────────────────────

export async function verifySlackRequest(
  signingSecret: string,
  slackSignature: string,
  timestamp: string,
  rawBody: string,
): Promise<boolean> {
  try {
    // Replay attack protection: reject requests older than 5 minutes
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - parseInt(timestamp, 10)) > 300) return false;

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(signingSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );

    const baseString = `v0:${timestamp}:${rawBody}`;
    const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(baseString));

    const hexSig = "v0=" + Array.from(new Uint8Array(sig))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");

    // Constant-time comparison
    if (hexSig.length !== slackSignature.length) return false;
    let diff = 0;
    for (let i = 0; i < hexSig.length; i++) {
      diff |= hexSig.charCodeAt(i) ^ slackSignature.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}

// ─── Adapter ───────────────────────────────────────────────────────────────

export class SlackAdapter implements PlatformAdapter {
  readonly platform = "slack";

  constructor(private readonly botToken: string) {}

  /** Parses a URL-form-encoded slash command payload from Slack. */
  parseIncoming(payload: unknown): IncomingMessage | null {
    // payload is expected to be a URLSearchParams-decoded object
    const params = payload as Record<string, string>;
    const text = params.text?.trim();
    if (!text) return null;

    const userId = params.user_id;
    const channelId = params.channel_id;
    if (!userId || !channelId) return null;

    return {
      platform: "slack",
      userId,
      chatId: channelId,
      text,
      messageId: params.trigger_id,
      timestamp: Date.now(),
      displayName: params.user_name,
      meta: {
        responseUrl: params.response_url ?? "",
        teamId: params.team_id ?? "",
      },
      raw: payload,
    };
  }

  async sendReply(msg: IncomingMessage, response: ProviderResponse | string): Promise<void> {
    const text = typeof response === "string" ? response : response.content;
    const responseUrl = msg.meta?.responseUrl;

    if (!responseUrl) {
      logger.error("Slack sendReply: missing responseUrl in meta");
      return;
    }

    const res = await fetch(responseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, response_type: "in_channel" }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => res.statusText);
      logger.error("Slack response_url post failed", { status: res.status, err });
    }
  }
}
