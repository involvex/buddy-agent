# Share draft — Buddy mobile reliability

Draft only. Do not post publicly from the agent.

## One-liner

Buddy’s Android app now gets proactive Expo push (reminders / morning / evening), queues messages offline, keeps local chat threads, and opens Chat when you tap a notification — on Expo SDK 58.

## What to try

1. Native rebuild the Android app after SDK 58 / `expo-notifications`.
2. Settings → Enable push notifications.
3. Set a reminder (or wait for morning/evening cron); tap the notification → lands in Chat.
4. Send while the worker socket is down → queued; reconnect flushes.

## Links

- Repo: https://github.com/involvex/buddy-agent
- Worker: https://buddy-agent.involvex.workers.dev
