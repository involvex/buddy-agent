# AGENTS.md

Agentic coding guidelines for the involvexs-buddy-agent codebase.

## Project Overview

- **Runtime**: Bun + Cloudflare Workers (Durable Objects)
- **Package Manager**: Bun workspaces
- **TypeScript**: Strict mode via @tsconfig/bun
- **Formatting**: Prettier with @involvex/prettier-config

## Package Structure

```
packages/
├── agent/       # BuddyAgent Durable Object (agents SDK)
├── worker/      # Cloudflare Worker entry point
├── memory/      # Memory storage (KV + D1 + Supermemory)
├── providers/   # AI provider adapters (Kilo, Gemini, Copilot, OpenCode)
├── platforms/   # Platform integrations (Telegram, Discord, Slack, WhatsApp)
└── shared/      # Shared types, errors, utilities
```

## Commands

### Type Checking

```bash
bun run typecheck              # All packages
bun run typecheck:agent       # Single package
bun run typecheck:memory
bun run typecheck:worker
bun run typecheck:providers
```

### Full check (format, lint, types, webui build, Expo)

```bash
bun run check
bun run check:expo             # expo install --check + expo-doctor
```

### Formatting

```bash
bun run format
```

### Development

```bash
bun run --filter @buddy/worker dev      # Dev server
bun run deploy:worker                  # Deploy to Cloudflare
bun run start:notify                    # Telegram notifier
bun run android                         # Expo Android (packages/mobile)
bun run start:mobile                    # Metro only
```

### Database Migrations

```bash
bun run --filter @buddy/worker migrate:local
bun run --filter @buddy/worker migrate:remote
```

**Note**: No test framework is configured yet. Do not write tests without confirming with the user.

## Code Style

### Imports

- Named imports only
- Include `.js` extension for local imports
- Use workspace aliases (`@buddy/agent`, `@buddy/shared`, etc.)

```typescript
import type {BuddyState, IncomingMessage} from '@buddy/shared'
import {buildContext} from './context.js'
import {Agent} from 'agents'
```

### Formatting (Prettier)

- 2 spaces, single quotes, trailing commas, semicolons
- Print width: 100
- Run `bun run format` before commits

### TypeScript

- Explicit types for parameters and returns
- `type` for unions, `interface` for objects
- Use optional chaining (`?.`) and nullish coalescing (`??`)
- Never use `any`

### Naming

- **Variables/functions**: camelCase
- **Classes/types**: PascalCase
- **Constants**: UPPER_SNAKE_CASE
- **Files**: kebab-case.ts

### Error Handling

Use custom error classes from `@buddy/shared`:

```typescript
import {
	BuddyError,
	ProviderError,
	ValidationError,
	RateLimitError,
} from '@buddy/shared'

throw new ProviderError('kilo', 'Request failed', cause)
logger.error('process() failed', {error: String(err), userId})
```

### Cloudflare Workers

#### Durable Objects

```typescript
import { Agent } from "agents";

export class BuddyAgent extends Agent<Env, BuddyState> {
  override initialState = { userId: "", preferences: {} };
  override async onStart(): Promise<void> { ... }
  override async onRequest(request: Request): Promise<Response> { ... }
}
```

#### SQL (Tagged Templates)

```typescript
this
	.sql`CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, role TEXT NOT NULL)`
const rows = this.sql<{role: string}>`SELECT role FROM messages LIMIT ${limit}`
```

#### waitUntil for Background Tasks

```typescript
this.ctx.waitUntil(this.process(incoming));
this.ctx.waitUntil((async () => { await Promise.all([upsertUser(...), insertMessage(...)]); })());
```

#### Env Bindings

```typescript
export interface Env {
	KILO_API_KEY: string
	BUDDY_DB: D1Database
	BUDDY_SESSIONS: KVNamespace
	BUDDY_AGENT: DurableObjectNamespace
}
```

### HTTP Requests

```typescript
const res = await fetch(url, {method: 'POST', body: JSON.stringify(payload)})
if (!res.ok) {
	const err = await res.text().catch(() => res.statusText)
	logger.error('Request failed', {status: res.status, err})
}
```

### Security

- Never log secrets or API keys
- Validate all user input
- Sanitize data before database insertion

### Platform-Specific Replies

```typescript
async function sendTelegram(token: string, chatId: string, text: string): Promise<void> {
  for (let i = 0; i < text.length; i += 4096) {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { ... });
  }
}
```

## Git Conventions

- Run `bun run format` before commits
- Run `bun run typecheck` before deploying
- Use conventional commits if adding commit hooks

## Known Gotchas

1. **KV expiration**: Use `expirationTtl` for TTL-based values
2. **D1 migrations**: Use `--remote` flag for production
3. **Wrangler config**: Uses `wrangler.jsonc` (JSON with comments)
4. **Package linking**: `bun run --filter @buddy/package-name script`
5. **Supermemory**: Requires external API key
