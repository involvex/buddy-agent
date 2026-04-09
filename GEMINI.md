# GEMINI.md

## Project Overview

**Buddy Agent** is a multi-platform AI chat agent running on Cloudflare Workers with Durable Objects (using the `agents` SDK). It provides a unified AI experience across messaging platforms like Telegram, Discord, Slack, and WhatsApp, featuring persistent memory and multi-provider AI routing.

### Key Architecture

The project is structured as a Bun-powered monorepo with the following packages:

- `packages/agent`: Core `BuddyAgent` Durable Object (Agents SDK). Handles conversation state, task classification, memory retrieval, and AI orchestration. Uses an internal SQLite database for local history, reminders, and usage stats.
- `packages/worker`: Cloudflare Worker entry point. Routes incoming webhooks from messaging platforms to the appropriate `BuddyAgent` instance.
- `packages/memory`: Persistence layer abstractions.
  - **D1**: Structured database for users, conversations, and cross-platform identity linking.
  - **KV**: Fast session storage and rate limiting.
  - **Supermemory**: Semantic long-term memory for personal facts and context.
- `packages/providers`: AI provider adapters (Kilo, Gemini, Copilot, Opencode). Implements a fallback routing matrix that selects the best model for a specific `TaskType`.
- `packages/platforms`: Integration adapters for parsing incoming messages and sending platform-aware replies.
- `packages/shared`: Shared TypeScript types, custom error classes, and a structured logger.
- `packages/telegram-notify`: A standalone service for background Telegram notifications.

## Building and Running

### Prerequisites

- [Bun](https://bun.sh/) runtime installed.
- [Wrangler](https://developers.cloudflare.com/workers/wrangler/install-and-update/) for Cloudflare development.

### Key Commands

| Command                                         | Description                                |
| :---------------------------------------------- | :----------------------------------------- |
| `bun install`                                   | Install all dependencies                   |
| `bun run typecheck`                             | Run type checking across all packages      |
| `bun run format`                                | Format code with Prettier                  |
| `bun run --filter @buddy/worker dev`            | Start local development server (Wrangler)  |
| `bun run deploy:worker`                         | Deploy the worker and agents to Cloudflare |
| `bun run --filter @buddy/worker migrate:local`  | Run D1 migrations locally                  |
| `bun run --filter @buddy/worker migrate:remote` | Run D1 migrations on remote                |
| `bun run start:notify`                          | Start the Telegram notification service    |

## Development Conventions

### Coding Style

- **TypeScript (Strict):** Adhere to strict type-checking. Prefer explicit interfaces and types for all data structures.
- **Composition over Inheritance:** Use functional patterns and composition where possible. Durable Objects extend the `Agent` base class from the `agents` SDK.
- **Async/Wait:** Heavy use of `this.ctx.waitUntil()` in Durable Objects for background tasks (e.g., persistence, fact extraction) to ensure fast response times for platforms.
- **Logging:** Use the structured `logger` from `@buddy/shared` for all significant events, including provider calls, memory operations, and errors.

### AI Orchestration

- **Task Classification:** All incoming messages are classified by `classifier.ts` into a `TaskType` (e.g., `quick`, `code`, `analysis`).
- **Routing Matrix:** The `@buddy/providers` package uses a fallback chain. If the preferred model for a task fails, it automatically tries the next one in the matrix.
- **User Overrides:** Users can explicitly set a provider using the `/use <provider>` command, which is persisted in the agent's DO state.

### Memory & State

- **Short-term:** Managed by KV (for session windows) and the DO's internal SQLite (for full history).
- **Long-term:** Handled by Supermemory for semantic search. BuddyAgent automatically extracts facts from conversations using heuristics.
- **Identity Linking:** Users can link accounts across platforms (e.g., link Telegram to Slack) using `/link <platform>:<id>`, allowing them to share memory.

### Platform Support (Phase 7 Status)

- **Telegram:** Fully implemented and primary development platform.
- **Discord, Slack, WhatsApp:** Basic adapters exist in `packages/platforms` and are handled in `BuddyAgent.ts`, but require full webhook routing in `packages/worker/src/index.ts`.

## Configuration & Secrets

The project requires several environment variables and secrets (configured in `wrangler.jsonc` and `.dev.vars` / `wrangler secret put`):

- `BUDDY_DB`: D1 Database binding.
- `BUDDY_SESSIONS`, `BUDDY_RATE_LIMITS`, `BUDDY_USER_CACHE`: KV namespace bindings.
- `KILO_API_KEY`, `GEMiNI_API_KEY`, `GH_TOKEN`, `OPENCODE_API_KEY`, `SUPERMEMORY_API_KEY`: AI provider keys.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`: Messaging platform secrets.
