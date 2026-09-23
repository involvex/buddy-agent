# @buddy/mobile

Android-only Expo SDK **57** client for BuddyAgent — lightweight terminal-themed UI (OpenClaw-lite).

## Prerequisites

- [Bun](https://bun.sh) (monorepo package manager)
- Android Studio / device with USB debugging or emulator
- A deployed `@buddy/worker` with `CLI_SECRET` set

## Setup

From the repo root:

```bash
bun install
```

Configure the app on first launch under **Settings**:

| Field          | Description                                                                          |
| -------------- | ------------------------------------------------------------------------------------ |
| **WORKER_URL** | Worker base URL, e.g. `http://127.0.0.1:8787` or `https://buddy.example.workers.dev` |
| **CLI_SECRET** | Same value as worker `CLI_SECRET` (sent as `x-cli-secret` and WebSocket `?secret=`)  |
| **USER_ID**    | Agent id segment (stored as `cli:{id}` on the wire)                                  |

Use **Agents** to create/switch local labels; switching updates `userId`.

## Run

```bash
bun run --filter @buddy/mobile start
# or
cd packages/mobile && bun run android
```

For a physical device pointing at a local worker, use your machine LAN IP instead of `127.0.0.1`.

## Features

- **Chat** — WebSocket to `{worker}/agents/BuddyAgent/cli:{userId}?secret=…` (same protocol as CLI)
- **Memories** — CRUD against `/api/memories`
- **Models** — `GET /api/models`, cloud selection; **Local** mode + optional GGUF download
- **Usage** — `GET /api/usage`

## Local LLM (optional)

`llama.rn` is not installed by default. The app degrades gracefully:

1. Download a small GGUF from **Models** (uses `expo-file-system`).
2. Select **LOCAL** model mode.
3. Chat uses on-device generation when the native module is linked.

To enable full on-device inference, add `llama.rn` in a dev client / prebuild workflow and rebuild Android.

## Scripts

| Script      | Command            |
| ----------- | ------------------ |
| `start`     | `expo start`       |
| `android`   | `expo run:android` |
| `typecheck` | `tsc --noEmit`     |
