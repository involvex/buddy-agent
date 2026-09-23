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
# or native Android (first time / after native dep changes):
cd packages/mobile
npx expo prebuild --platform android --clean
bun run android
```

For a physical device pointing at a local worker, use your machine LAN IP instead of `127.0.0.1`.

### Windows Android build notes

The monorepo path is long; CMake/Ninja often fails with
`cannot be safely placed under this directory` /
`manifest 'build.ninja' still dirty after 100 tries`.

This package mitigates that by:

- Building **arm64-v8a only** (`expo-build-properties`)
- Keeping **llama.rn unlinked** by default (`react-native.config.js`)

If it still fails:

1. Delete `android/app/.cxx`, `android/app/build`, `android/build`
2. Enable Win32 long paths (reboot after):  
   `New-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name 'LongPathsEnabled' -Value 1 -PropertyType DWORD -Force`
3. Replace Android SDK CMake’s `ninja.exe` with [Ninja ≥ 1.12.1](https://github.com/ninja-build/ninja/releases)  
   (usually under `%LOCALAPPDATA%\Android\Sdk\cmake\<version>\bin\`)

## Features

- **Chat** — WebSocket to `{worker}/agents/BuddyAgent/cli:{userId}?secret=…` (same protocol as CLI)
- **Memories** — CRUD against `/api/memories`
- **Models** — `GET /api/models`, cloud selection; **Local** mode + optional GGUF download
- **Usage** — `GET /api/usage`

## Local LLM (optional)

On-device inference is **opt-in** (native C++ is too heavy for default Windows builds):

1. `bun add llama.rn` in `packages/mobile`
2. Remove the `llama.rn` block from `react-native.config.js`
3. `npx expo prebuild --platform android --clean && bun run android`
4. Download a GGUF in **Models**, select **LOCAL**

## Scripts

| Script      | Command            |
| ----------- | ------------------ |
| `start`     | `expo start`       |
| `android`   | `expo run:android` |
| `typecheck` | `tsc --noEmit`     |
