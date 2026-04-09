# Copilot Instructions — involvexs-buddy-agent

> Canonical reference: `AGENTS.md` in the repo root. This file is a quick-start summary.

## Project Overview

**Buddy** is a multi-platform AI assistant (Telegram, Discord, Slack, WhatsApp) built on Cloudflare Workers + Durable Objects using the `agents` SDK. Each user gets their own `BuddyAgent` Durable Object instance (keyed `<platform>:<userId>`).

## Workspace Layout

| Package              | Name               | Purpose                                                |
| -------------------- | ------------------ | ------------------------------------------------------ |
| `packages/agent`     | `@buddy/agent`     | `BuddyAgent` Durable Object — core per-user logic      |
| `packages/worker`    | `@buddy/worker`    | CF Worker entry point — webhook routing, cron dispatch |
| `packages/memory`    | `@buddy/memory`    | KV + D1 + Supermemory storage layer                    |
| `packages/providers` | `@buddy/providers` | AI provider adapters (Kilo, Gemini, Copilot, OpenCode) |
| `packages/platforms` | `@buddy/platforms` | Platform-specific send/parse helpers                   |
| `packages/shared`    | `@buddy/shared`    | Shared types, errors, logger, utils                    |

## Commands

```bash
# Typecheck
bun run typecheck                          # all packages
bun run typecheck:agent                    # per-package (agent|worker|memory|providers|platforms|shared)

# Format
bun run format                             # Prettier across all packages

# Dev / Deploy
bun run --filter @buddy/worker dev         # local dev server
bun run deploy:worker                      # deploy worker to Cloudflare

# D1 Migrations
bun run --filter @buddy/worker migrate:local   # apply migrations locally
bun run --filter @buddy/worker migrate:remote  # apply migrations to production (--remote)
```

> ⚠️ There is **no test framework**. Do not add or run tests without explicit user confirmation.

## Architecture Patterns

### Request flow

```
Platform webhook → Worker (packages/worker/src/index.ts)
  → verifySignature()
  → dispatchToAgent(incoming)           // routes to DO stub
    → BuddyAgent.onRequest(request)     // Durable Object
      → this.ctx.waitUntil(process())   // fire-and-forget
        → classifyTask(text)            // packages/agent/src/classifier.ts
        → buildContext(...)             // packages/agent/src/context.ts
        → callProvider(...)             // packages/providers/src/index.ts
        → sendReply(incoming, text)     // platform-aware reply
```

### Cron triggers (defined in wrangler.jsonc)

| Cron           | Handler           | DO method                       |
| -------------- | ----------------- | ------------------------------- |
| `0 7 * * *`    | `morningBriefing` | `X-Buddy-Cron: morningBriefing` |
| `0 18 * * *`   | `eveningWrapUp`   | `X-Buddy-Cron: eveningWrapUp`   |
| `*/15 * * * *` | `reminderCheck`   | `X-Buddy-Cron: reminderCheck`   |

Worker forwards cron to every active DO via `X-Buddy-Cron` header + JSON body.

### Durable Object SQLite (per-user, in DO)

Tables created in `onStart()`:

- `messages` — conversation history
- `user_facts` — per-user remembered facts
- `reminders` — scheduled reminder rows (`trigger_at`, `chat_id`, `delivered`)
- `usage_stats` — token usage bucketed by date

Always use tagged template syntax — **never** string interpolation:

```typescript
this.sql`SELECT * FROM messages WHERE role = ${'user'}`
```

### Task Classification (`classifier.ts`)

`classifyTask(text)` returns a `TaskType` used to select the right provider:

- `/use <provider>` command overrides classification
- `< 80 chars` and no code → `"quick"`
- Otherwise: keyword scoring across `code`, `dev-complex`, `analysis`, `writing`, `creative`, `factual`

### Context Building (`context.ts`)

`buildContext(incoming, history, facts, displayName?)` assembles:

- Base system prompt (Buddy persona)
- Injected memory facts from Supermemory (`[Memory — relevant facts]`)
- Last 20 messages from session history
- Current user message appended

## Cloudflare Bindings

| Binding                 | Type         | Purpose                    |
| ----------------------- | ------------ | -------------------------- |
| `BUDDY_AGENT`           | DO namespace | Per-user Durable Object    |
| `BUDDY_DB`              | D1           | Global relational storage  |
| `BUDDY_SESSIONS`        | KV           | Session message history    |
| `BUDDY_RATE_LIMITS`     | KV           | Per-user rate counters     |
| `BUDDY_USER_CACHE`      | KV           | Cached user preferences    |
| `BUDDY_PROVIDER_STATUS` | KV           | Provider health flags      |
| `BUDDY_PENDING`         | KV           | Pending deferred responses |

All bindings are declared on the `Env` interface in `packages/agent/src/BuddyAgent.ts`.

## Secrets

These must match **exactly** (including casing):

```
TELEGRAM_BOT_TOKEN
TELEGRAM_WEBHOOK_SECRET
KILO_API_KEY
GEMiNI_API_KEY        ← intentional non-standard casing, do NOT fix
GH_TOKEN
OPENCODE_API_KEY
SUPERMEMORY_API_KEY
```

Optional platform secrets: `DISCORD_APP_ID`, `DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN`,
`SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.

## Code Conventions

### TypeScript

- Strict mode (`tsconfig.json` extends `@tsconfig/bun`)
- Use `type` for unions/primitives, `interface` for object shapes
- **Never** use `any`
- Named imports only — no default imports
- Local imports **must** use `.js` extension: `import { foo } from './foo.js'`
- Workspace packages: `import { ... } from '@buddy/shared'`

### Naming

| Category              | Style                 | Example                         |
| --------------------- | --------------------- | ------------------------------- |
| Variables & functions | camelCase             | `chatId`, `sendReply`           |
| Classes & types       | PascalCase            | `BuddyAgent`, `IncomingMessage` |
| Constants             | UPPER_SNAKE_CASE      | `MAX_MESSAGE_LENGTH`            |
| Files                 | kebab-case            | `buddy-agent.ts`                |
| DO instance keys      | `<platform>:<userId>` | `telegram:12345`                |

### Error handling

Always use custom errors from `@buddy/shared`:

```typescript
import {
	BuddyError,
	ProviderError,
	RateLimitError,
	ValidationError,
	MemoryError,
} from '@buddy/shared'
throw new ProviderError('kilo', 'timeout', cause)
```

### Logging

```typescript
import {logger} from '@buddy/shared'
logger.info('message', {userId, platform})
logger.error('message', {error: String(err), userId})
```

### KV Storage

Use `expirationTtl` (seconds), **not** `expiration` (timestamp):

```typescript
await env.BUDDY_SESSIONS.put(key, value, {expirationTtl: 86400})
```

### Background tasks (DO)

```typescript
this.ctx.waitUntil(someAsyncFn()) // fire-and-forget inside DO
```

### Telegram messages

Chunk at **4096 characters** — the platform limit. Always split before sending.

## Key Types (`@buddy/shared`)

```typescript
type TaskType =
	| 'quick'
	| 'code'
	| 'dev-complex'
	| 'analysis'
	| 'writing'
	| 'creative'
	| 'factual'
type ProviderId = 'kilo' | 'gemini' | 'copilot' | 'opencode'
type Platform = 'telegram' | 'discord' | 'slack' | 'whatsapp'

interface IncomingMessage {
	platform: Platform
	userId: string
	chatId: string
	text: string
	messageId?: string
	threadId?: string
	timestamp: number
	displayName?: string
	meta?: Record<string, unknown>
	raw?: unknown
}

interface BuddyState {
	userId: string
	displayName?: string
	preferences: UserPreferences
	activeConvId?: string
	lastActive?: number
}
```

## Critical Gotchas

- `GEMiNI_API_KEY` — intentional typo/casing; **never** correct it
- Wrangler config is `wrangler.jsonc` (JSON with comments), not `.toml`
- D1 migrations live at `packages/memory/migrations/`; run with `--remote` for production
- All DO SQL must use tagged templates (`this.sql\`...\``), never string concatenation
- Local imports need `.js` extension even in `.ts` files
- Run scripts with filter syntax: `bun run --filter @buddy/worker <script>`
- Prettier config: 2 spaces, single quotes, trailing commas, semicolons, 100 char print width (`@involvex/prettier-config`)
- Discord uses **deferred responses** (type 5) — actual reply sent asynchronously
- Slack verifies HMAC-SHA256 + 5-minute timestamp window before processing

## Webhook Verification Patterns

| Platform | Verification                              |
| -------- | ----------------------------------------- |
| Telegram | `X-Telegram-Bot-Api-Secret-Token` header  |
| Discord  | Ed25519 signature on body                 |
| Slack    | HMAC-SHA256 (`v0=...`) + timestamp < 5min |
| WhatsApp | GET `hub.verify_token` challenge on setup |
