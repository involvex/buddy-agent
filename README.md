# involvexs-buddy-agent

A multi-platform AI chat agent that connects to various messaging platforms, running on Cloudflare Workers with Durable Objects.

## Features

- **Multi-Platform Support** - Connect to Telegram, Discord, Slack, and WhatsApp
- **AI Provider Adapters** - Support for Kilo, Gemini, Copilot, and OpenCode
- **Memory Storage** - Persistent memory via KV, D1, and Supermemory
- **Durable Objects** - Stateful AI agents with persistent sessions
- **TypeScript** - Full type safety with strict mode

## Tech Stack

- **Runtime**: Bun
- **Platform**: Cloudflare Workers
- **State Management**: Durable Objects (Agents SDK)
- **Language**: TypeScript (strict mode)
- **Formatting**: Prettier

## Quick Start

```bash
# Install dependencies
bun install

# Run type checking
bun run typecheck

# Format code
bun run format
```

## Commands

| Command                                         | Description                       |
| ----------------------------------------------- | --------------------------------- |
| `bun run typecheck`                             | Run type checking on all packages |
| `bun run format`                                | Format code with Prettier         |
| `bun run --filter @buddy/worker dev`            | Start development server          |
| `bun run deploy:worker`                         | Deploy to Cloudflare              |
| `bun run start:notify`                          | Start Telegram notifier           |
| `bun run --filter @buddy/worker migrate:local`  | Run database migrations locally   |
| `bun run --filter @buddy/worker migrate:remote` | Run database migrations on remote |

## Package Structure

```
packages/
├── agent/           # BuddyAgent Durable Object (Agents SDK)
├── worker/          # Cloudflare Worker entry point
├── memory/          # Memory storage (KV + D1 + Supermemory)
├── providers/       # AI provider adapters (Kilo, Gemini, Copilot, OpenCode)
├── platforms/       # Platform integrations (Telegram, Discord, Slack, WhatsApp)
├── shared/          # Shared types, errors, utilities
└── telegram-notify/ # Telegram notification service
```

## Configuration

The following environment variables and bindings are required:

- `KILO_API_KEY` - Kilo AI API key
- `BUDDY_DB` - D1 database for persistent storage
- `BUDDY_SESSIONS` - KV namespace for session management
- `BUDDY_AGENT` - Durable Object namespace for agent instances

## Development

```bash
# Start the worker in development mode
bun run --filter @buddy/worker dev
```

## License

MIT License - Copyright (c) 2025 involvex
