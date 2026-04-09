import { routeAgentRequest } from "agents";
import { BuddyAgent } from "@buddy/agent";
import type { Env } from "@buddy/agent";
import type { IncomingMessage } from "@buddy/shared";

export { BuddyAgent };

// ─── Telegram webhook helpers ────────────────────────────────────────────────

function verifyTelegramSecret(req: Request, env: Env): boolean {
  const secret = req.headers.get("X-Telegram-Bot-Api-Secret-Token");
  return secret === env.TELEGRAM_WEBHOOK_SECRET;
}

function parseTelegramUpdate(body: unknown): IncomingMessage | null {
  const update = body as Record<string, unknown>;
  const msg = (update.message ?? update.edited_message) as Record<string, unknown> | undefined;
  if (!msg) return null;

  const from = msg.from as Record<string, unknown> | undefined;
  const chat = msg.chat as Record<string, unknown>;

  const userId = String(from?.id ?? "unknown");
  const chatId = String(chat.id);
  const text   = String(msg.text ?? msg.caption ?? "");
  const msgId  = String(msg.message_id ?? "");

  if (!text.trim()) return null;

  return {
    platform:    "telegram",
    userId,
    chatId,
    text,
    messageId:   msgId,
    displayName: String(from?.first_name ?? ""),
    timestamp:   Date.now(),
    raw:         body,
  };
}

// ─── Discord helpers ─────────────────────────────────────────────────────────

function hexToUint8(hex: string): Uint8Array {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

async function verifyDiscordRequest(
  publicKey: string,
  signature: string,
  timestamp: string,
  body: string,
): Promise<boolean> {
  try {
    const encoder  = new TextEncoder();
    const keyBytes = hexToUint8(publicKey);
    const sigBytes = hexToUint8(signature);
    const msgBytes = encoder.encode(timestamp + body);

    const key = await crypto.subtle.importKey(
      "raw", keyBytes,
      { name: "Ed25519" } as EcKeyImportParams,
      false, ["verify"],
    );
    return crypto.subtle.verify({ name: "Ed25519" }, key, sigBytes, msgBytes);
  } catch {
    return false;
  }
}

// ─── Slack helpers ───────────────────────────────────────────────────────────

async function verifySlackRequest(
  signingSecret: string,
  slackSig: string,
  timestamp: string,
  body: string,
): Promise<boolean> {
  try {
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;

    const encoder   = new TextEncoder();
    const baseStr   = `v0:${timestamp}:${body}`;
    const key       = await crypto.subtle.importKey(
      "raw", encoder.encode(signingSecret),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const sigBuf    = await crypto.subtle.sign("HMAC", key, encoder.encode(baseStr));
    const computed  = "v0=" + Array.from(new Uint8Array(sigBuf))
      .map(b => b.toString(16).padStart(2, "0")).join("");
    return computed === slackSig;
  } catch {
    return false;
  }
}

// ─── Helper: dispatch IncomingMessage to the agent DO ────────────────────────

function dispatchToAgent(incoming: IncomingMessage, env: Env, ctx: ExecutionContext): void {
  const instanceName = `${incoming.platform}:${incoming.userId}`;
  const id   = env.BUDDY_AGENT.idFromName(instanceName);
  const stub = env.BUDDY_AGENT.get(id);

  const doReq = new Request("https://buddy-internal/message", {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify(incoming),
  });

  ctx.waitUntil(stub.fetch(doReq));
}

// ─── Worker export ────────────────────────────────────────────────────────────

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === "/health") {
      return new Response(JSON.stringify({ status: "ok", ts: Date.now() }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // ── Telegram webhook ────────────────────────────────────────────────────
    if (url.pathname === "/webhook/telegram" && request.method === "POST") {
      if (!verifyTelegramSecret(request, env)) {
        return new Response("Unauthorized", { status: 401 });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return new Response("Bad Request", { status: 400 });
      }

      const incoming = parseTelegramUpdate(body);
      if (!incoming) {
        // Telegram sends update types we don't handle (e.g. channel_post, callback_query).
        return new Response("ok");
      }

      // Route to a per-user BuddyAgent Durable Object.
      const instanceName = `telegram:${incoming.userId}`;

      // Build a synthetic request to forward to the DO.
      const doReq = new Request("https://buddy-internal/message", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(incoming),
      });

      // Use the Agents SDK router to get (or create) the correct DO instance.
      const agentResp = await routeAgentRequest(
        doReq,
        env,
        {
          prefix: "",
          onError: (err: unknown) => {
            console.error("DO error:", err);
            return new Response("Internal Server Error", { status: 500 });
          },
        } as Parameters<typeof routeAgentRequest>[2],
      );

      // If routeAgentRequest doesn't match, fall back to direct DO stub.
      if (!agentResp || agentResp.status === 404) {
        const id = env.BUDDY_AGENT.idFromName(instanceName);
        ctx.waitUntil(env.BUDDY_AGENT.get(id).fetch(doReq));
      }

      return new Response("ok");
    }

    // ── Discord webhook ─────────────────────────────────────────────────────
    if (url.pathname === "/webhook/discord" && request.method === "POST") {
      const sig       = request.headers.get("X-Signature-Ed25519") ?? "";
      const timestamp = request.headers.get("X-Signature-Timestamp") ?? "";
      const rawBody   = await request.text();

      const valid = await verifyDiscordRequest(env.DISCORD_PUBLIC_KEY ?? "", sig, timestamp, rawBody);
      if (!valid) return new Response("Invalid signature", { status: 401 });

      const body = JSON.parse(rawBody) as Record<string, unknown>;

      // Discord PING — must return {type:1} immediately
      if (body.type === 1) {
        return new Response(JSON.stringify({ type: 1 }), {
          headers: { "Content-Type": "application/json" },
        });
      }

      // Extract text from slash command options or message content
      const data    = body.data as Record<string, unknown> | undefined;
      const options = (data?.options as Array<{ value: string }> | undefined) ?? [];
      const text    = (options[0]?.value ?? (body.content as string | undefined) ?? "").trim();

      if (!text) {
        return new Response(JSON.stringify({ type: 4, data: { content: "Please provide a message." } }), {
          headers: { "Content-Type": "application/json" },
        });
      }

      const interaction = body as {
        id?: string;
        guild_id?: string;
        channel_id?: string;
        token?: string;
        application_id?: string;
        member?: { user?: { id?: string; username?: string } };
        user?: { id?: string; username?: string };
      };
      const userObj = interaction.member?.user ?? interaction.user ?? {};
      const userId  = String(userObj.id ?? "unknown");

      const incoming: IncomingMessage = {
        platform:    "discord",
        userId,
        chatId:      String(interaction.channel_id ?? interaction.guild_id ?? "dm"),
        text,
        messageId:   String(interaction.id ?? ""),
        displayName: String(userObj.username ?? ""),
        timestamp:   Date.now(),
        meta: {
          discordToken: String(interaction.token ?? ""),
          discordAppId: String(interaction.application_id ?? ""),
        },
        raw: body,
      };

      // Acknowledge immediately with deferred message response (type 5)
      dispatchToAgent(incoming, env, ctx);

      return new Response(JSON.stringify({ type: 5 }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // ── Slack webhook ───────────────────────────────────────────────────────
    if (url.pathname === "/webhook/slack" && request.method === "POST") {
      const slackSig  = request.headers.get("X-Slack-Signature") ?? "";
      const timestamp = request.headers.get("X-Slack-Request-Timestamp") ?? "";
      const rawBody   = await request.text();

      const valid = await verifySlackRequest(env.SLACK_SIGNING_SECRET ?? "", slackSig, timestamp, rawBody);
      if (!valid) return new Response("Invalid signature", { status: 401 });

      // Parse JSON or url-encoded (slash commands)
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = Object.fromEntries(new URLSearchParams(rawBody));
      }

      // Slack URL verification challenge
      if (body.type === "url_verification") {
        return new Response(JSON.stringify({ challenge: body.challenge }), {
          headers: { "Content-Type": "application/json" },
        });
      }

      const event  = body.event as Record<string, unknown> | undefined;
      const text   = String((body.text as string | undefined) ?? (event?.text as string | undefined) ?? "").trim();
      if (!text) return new Response("ok");

      const userId    = String((body.user_id as string | undefined) ?? (event?.user as string | undefined) ?? "unknown");
      const channelId = String((body.channel_id as string | undefined) ?? (event?.channel as string | undefined) ?? "unknown");

      const incoming: IncomingMessage = {
        platform:    "slack",
        userId,
        chatId:      channelId,
        text,
        messageId:   String(body.trigger_id ?? event?.ts ?? ""),
        displayName: String(body.user_name ?? ""),
        timestamp:   Date.now(),
        meta: { responseUrl: String(body.response_url ?? "") },
        raw: body,
      };

      // Slack requires immediate 200 response; process async
      dispatchToAgent(incoming, env, ctx);
      return new Response("ok");
    }

    // ── WhatsApp webhook — challenge verification (GET) ─────────────────────
    if (url.pathname === "/webhook/whatsapp" && request.method === "GET") {
      const mode      = url.searchParams.get("hub.mode");
      const token     = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");

      if (mode === "subscribe" && token === env.WHATSAPP_VERIFY_TOKEN) {
        return new Response(challenge ?? "", { status: 200 });
      }
      return new Response("Forbidden", { status: 403 });
    }

    // ── WhatsApp webhook — incoming messages (POST) ─────────────────────────
    if (url.pathname === "/webhook/whatsapp" && request.method === "POST") {
      let body: unknown;
      try { body = await request.json(); } catch { return new Response("Bad Request", { status: 400 }); }

      const entry   = ((body as Record<string, unknown>).entry as unknown[])?.[0] as Record<string, unknown> | undefined;
      const change  = (entry?.changes as unknown[])?.[0] as Record<string, unknown> | undefined;
      const value   = change?.value as Record<string, unknown> | undefined;
      const message = (value?.messages as unknown[])?.[0] as Record<string, unknown> | undefined;

      if (!message) return new Response("ok");

      const text = String((message.text as Record<string, unknown> | undefined)?.body ?? "").trim();
      if (!text) return new Response("ok");

      const phoneNumberId = String((value?.metadata as Record<string, unknown> | undefined)?.phone_number_id ?? "");
      const userId        = String(message.from ?? "unknown");

      const incoming: IncomingMessage = {
        platform:  "whatsapp",
        userId,
        chatId:    userId,
        text,
        messageId: String(message.id ?? ""),
        timestamp: Date.now(),
        meta:      { phoneNumberId },
        raw:       body,
      };

      dispatchToAgent(incoming, env, ctx);
      return new Response(JSON.stringify({ status: "ok" }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // ── Agents SDK DO routing (for direct /agents/* calls) ─────────────────
    const agentRouted = await routeAgentRequest(request, env);
    if (agentRouted) return agentRouted;

    return new Response("Not Found", { status: 404 });
  },

  // ── Cron handler ───────────────────────────────────────────────────────────

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(handleCron(controller.cron, env));
  },
} satisfies ExportedHandler<Env>;

// ─── Cron dispatcher ──────────────────────────────────────────────────────────

async function handleCron(cron: string, env: Env): Promise<void> {
  const adminChatId = env.TELEGRAM_CHAT_ID;
  if (!adminChatId) return;

  const instanceName = `telegram:${adminChatId}`;
  const id   = env.BUDDY_AGENT.idFromName(instanceName);
  const stub = env.BUDDY_AGENT.get(id);

  let method: string;
  if (cron === "0 7 * * *")       method = "morningBriefing";
  else if (cron === "0 18 * * *") method = "eveningWrapUp";
  else                            method = "reminderCheck";

  const cronReq = new Request("https://buddy-internal/cron", {
    method:  "POST",
    headers: { "Content-Type": "application/json", "X-Buddy-Cron": method },
    body:    JSON.stringify({ chatId: adminChatId }),
  });

  await stub.fetch(cronReq);
}

