# @buddy/mobile

Android-only Expo SDK **58** client for BuddyAgent — lightweight terminal-themed UI (OpenClaw-lite).

## Prerequisites

- [Bun](https://bun.sh) (monorepo package manager)
- Android Studio / device with USB debugging or emulator
- A deployed `@buddy/worker` with `CLI_SECRET` set (or local `wrangler`/`bun` worker on `:8787`)

## Auto-wiring

On launch the app fills empty connection fields from:

1. Expo `extra` baked at prebuild from repo-root `.env` (`CLI_SECRET`, `BUDDY_AGENT_URL` / `EXPO_PUBLIC_*`)
2. Health probes, in order: saved URL → baked URL → `https://buddy-agent.involvex.workers.dev` → Android emulator `http://10.0.2.2:8787` → `127.0.0.1` / `localhost`

Override anytime under **Settings → CONFIG**, or tap **AUTO-WIRE / PROBE**.

## Setup

From the repo root:

```bash
bun install
```

| Field          | Description                                                         |
| -------------- | ------------------------------------------------------------------- |
| **WORKER_URL** | Worker base URL (defaults to production / first healthy probe)      |
| **CLI_SECRET** | Same as worker `CLI_SECRET` (`x-cli-secret` / WebSocket `?secret=`) |
| **USER_ID**    | Agent id segment (stored as `cli:{id}` on the wire)                 |

## Run

From repo root:

```bash
bun run android
```

Or:

```bash
bun run start:mobile
# native rebuild after native dep / icon / plugin changes:
cd packages/mobile
npx expo prebuild --platform android --clean
bun run android
```

For a physical device + local worker, set **WORKER_URL** to your LAN IP (not `127.0.0.1`).

### Windows Android build notes

The monorepo path is long; CMake/Ninja often fails with
`cannot be safely placed under this directory` /
`manifest 'build.ninja' still dirty after 100 tries`.

Mitigations in this package:

- **arm64-v8a only** (`expo-build-properties`)
- **llama.rn unlinked** by default (`react-native.config.js`)
- Bun `linker = "hoisted"` + CMake 3.31.6 plugin
- Monorepo React pinned to `19.2.3` (avoids expo-doctor duplicate native module noise)

If `expo-doctor` reports nested `packages/mobile/node_modules` duplicates after a messy install:

```bash
rm -rf node_modules packages/*/node_modules
bun install
bun run check:expo
```

If the native build still fails: clean `.cxx`/`build`, enable Win32 long paths, use Ninja ≥ 1.12.1 under the Android SDK CMake `bin/`.

## Features

Tabs: **Chat** · **Agents** (Agents / Memory / Models / Usage) · **Settings** (Config / Usage)

- **Chat** — WebSocket `{worker}/agents/BuddyAgent/cli:{userId}?secret=…`
- **Threads** — local multi-conversation history (AsyncStorage on device)
- **Offline queue** — outbound cloud messages queued when the socket is down; flushed on reconnect
- **Push** — Expo notifications for reminders / morning / evening (`Settings → Enable push`); tapping a notification opens **Chat** and inserts the alert into the thread
- **Memories** — `/api/memories`; **Show in chat** prefills the Chat composer and switches tabs
- **Models** — `/api/models` + optional local GGUF
- **Usage** — `/api/usage`

Push needs a **native rebuild** after `expo-notifications` / `POST_NOTIFICATIONS` changes (not OTA). Apply D1 migration `0003_push_tokens` on the worker before registration works remotely.

## Local LLM

On-device GGUF via **llama.rn** + **expo-document-picker**:

1. Rebuild native Android after installing `llama.rn` (`bun run android` / prebuild)
2. **Agents → Models → PICK GGUF FROM PHONE** — choose a `.gguf` already in Downloads/Files
3. The file is copied into app-private storage (required for mmap), then loaded
4. Tap **USE LOCAL MODE** and chat

Optional: **DOWNLOAD GGUF** from a URL (slow / large — prefer pick for phone downloads).

If Windows CMake fails linking `llama.rn`, temporarily exclude it again in `react-native.config.js`.

## Scripts

| Script       | Command                                   |
| ------------ | ----------------------------------------- |
| `start`      | `expo start`                              |
| `android`    | `expo run:android`                        |
| `typecheck`  | `tsc --noEmit`                            |
| `check:expo` | `expo install --check && npx expo-doctor` |
