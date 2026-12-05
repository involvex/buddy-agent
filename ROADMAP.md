# ROADMAP

## Now

- [ ] Native Android rebuild for Expo SDK 58 + smoke Expo push, offline queue, and local threads on device
- [ ] Notification tap opens Chat (use push `kind` / `id` data)
- [ ] Memories “Show in chat” navigates into Chat with prefilled context

## Later

- [ ] Offline queue covers hybrid when cloud is required but WS never connected
- [ ] EAS `projectId` / production Expo push token path if release builds fail registration
- [ ] Share draft for mobile reliability + SDK 58 (draft `SHARE.md`, do not post publicly)

## Done

- [x] Mobile reliability: Expo push (proactive), offline send queue, local chat threads (#1)
- [x] Expo SDK 57 → 58 upgrade (#2)
- [x] ESLint cleanups for BuddyAgent push lookup + D1 push helpers
