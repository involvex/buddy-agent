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

| Command                                         | Description                                           |
| ----------------------------------------------- | ----------------------------------------------------- |
| `bun run start:cli`                             | Start the Buddy CLI                                   |
| `bun run start:ui`                              | Build/serve WebUI (`buddy-agent ui`)                  |
| `bun run start:mobile`                          | Start Expo Metro                                      |
| `bun run android`                               | Build/run Android app (`expo run:android`)            |
| `bun run check`                                 | format + lint + typecheck + webui build + expo-doctor |
| `bun run typecheck`                             | Run type checking on all packages                     |
| `bun run format`                                | Format code with Prettier                             |
| `bun run --filter @buddy/worker dev`            | Start development server                              |
| `bun run deploy:worker`                         | Deploy to Cloudflare                                  |
| `bun run start:notify`                          | Start Telegram notifier                               |
| `bun run --filter @buddy/worker migrate:local`  | Run database migrations locally                       |
| `bun run --filter @buddy/worker migrate:remote` | Run database migrations on remote                     |

## Package Structure

```
packages/
├── cli/             # Terminal UI client with local slash commands
├── webui/           # Browser UI (hacker theme); `buddy-agent ui`
├── mobile/          # Expo Android client (chat, memories, models, local LLM)
├── agent/           # BuddyAgent Durable Object (Agents SDK)
├── worker/          # Cloudflare Worker entry point (+ /api/models, /api/memories)
├── memory/          # Memory storage (KV + D1 + Supermemory)
├── providers/       # AI provider adapters + live model discovery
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

## CLI custom commands

Buddy CLI loads built-in commands from `packages\cli\src\commands\` and can load extra local
slash commands from `%USERPROFILE%\.buddy-agent\commands` by default.

You can override the custom command directory with `BUDDY_COMMANDS_DIR` or
`buddy-agent --commands-dir <path>`.

Each command module can export `command`, `commands`, or a default export containing one command
or an array of commands.

```js
export default {
	name: 'hello',
	description: 'Show a local greeting',
	scope: 'local',
	async execute({args, addMessage}) {
		addMessage({
			role: 'buddy',
			text: `Hello ${args || 'there'}!`,
		})
	},
}
```

Local commands handle their own UI behavior. Slash commands that are not handled locally are still
forwarded to Buddy.

## Telegram slash commands

Buddy handles slash commands in-chat (e.g. `/help`, `/new`, `/provider`, `/model`). To register them
in Telegram's autocomplete menu, run:

```bash
TELEGRAM_BOT_TOKEN=<token> bun run packages/worker/scripts/register-telegram-commands.ts
```

Re-run whenever the command list changes. Optionally set `TELEGRAM_BOT_USERNAME` in worker secrets
so `/help@YourBot` is normalized correctly.

## Discord slash commands

If you change the registered Discord command list, re-register the application commands before
testing:

```bash
DISCORD_APP_ID=<id> DISCORD_BOT_TOKEN=<token> bun run packages/worker/scripts/register-discord-commands.ts
```

## License

MIT License - Copyright (c) 2025 involvex
