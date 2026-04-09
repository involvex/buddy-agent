#!/usr/bin/env bun
/**
 * Buddy Telegram Notifier
 * TypeScript port of notifier.py — sends Telegram notifications from Claude hooks.
 * Runs as a CLI tool via `bun run src/notifier.ts <message> [flags]`
 */

import { readFileSync, writeFileSync, mkdirSync, appendFileSync, existsSync, readdirSync, statSync } from "fs";
import { join, extname } from "path";
import { spawnSync } from "child_process";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

interface TelegramConfig {
  bot_token: string;
  chat_id: string;
}

interface NotificationsConfig {
  timeout: number;
  retry: { enabled: boolean; max_attempts: number; delay: number };
}

interface LoggingConfig {
  enabled: boolean;
  level: "INFO" | "DEBUG" | "ERROR";
  file: string;
  debug_mode: boolean;
}

interface AppConfig {
  telegram: TelegramConfig;
  notifications: NotificationsConfig;
  logging: LoggingConfig;
  conversation: { session_timeout: number; store_history: boolean };
  response_handling: { response_file: string };
}

function loadConfig(): AppConfig {
  const defaults: AppConfig = {
    telegram: {
      bot_token: process.env.BOT_TOKEN ?? process.env.TELEGRAM_BOT_TOKEN ?? "",
      chat_id: process.env.TELEGRAM_CHAT_ID ?? "",
    },
    notifications: {
      timeout: 300,
      retry: { enabled: true, max_attempts: 3, delay: 2 },
    },
    logging: {
      enabled: true,
      level: "INFO",
      file: "claude-hooks.log",
      debug_mode: false,
    },
    conversation: { session_timeout: 600, store_history: false },
    response_handling: { response_file: "telegram_response.json" },
  };

  const configPath = join(import.meta.dirname, "..", "config.json");
  if (existsSync(configPath)) {
    try {
      const raw = JSON.parse(readFileSync(configPath, "utf-8")) as unknown;
      return deepMerge(defaults, substituteEnv(raw)) as AppConfig;
    } catch {
      // fall through to defaults
    }
  }
  return defaults;
}

function substituteEnv(obj: unknown): unknown {
  if (typeof obj === "string" && obj.startsWith("${") && obj.endsWith("}")) {
    const key = obj.slice(2, -1);
    return process.env[key] ?? obj;
  }
  if (Array.isArray(obj)) return obj.map(substituteEnv);
  if (obj !== null && typeof obj === "object") {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, substituteEnv(v)])
    );
  }
  return obj;
}

function deepMerge(base: unknown, override: unknown): unknown {
  if (override === null || override === undefined) return base;
  if (typeof base !== "object" || typeof override !== "object") return override;
  if (Array.isArray(base) || Array.isArray(override)) return override;
  const result = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(override as Record<string, unknown>)) {
    result[k] = k in result ? deepMerge(result[k], v) : v;
  }
  return result;
}

const config = loadConfig();

// ---------------------------------------------------------------------------
// Logger (mirrors Python logging.FileHandler + optional StreamHandler)
// ---------------------------------------------------------------------------

const logFile = config.logging.file;
let debugMode = config.logging.debug_mode;

function log(level: "INFO" | "DEBUG" | "ERROR", message: string): void {
  if (!config.logging.enabled) return;
  if (level === "DEBUG" && !debugMode) return;
  const ts = new Date().toISOString().replace("T", " ").slice(0, 19);
  const line = `${ts} - notifier - ${level} - ${message}\n`;
  try { appendFileSync(logFile, line); } catch { /* ignore fs errors */ }
  if (debugMode || level === "ERROR") process.stderr.write(line);
}

// ---------------------------------------------------------------------------
// Project Context
// ---------------------------------------------------------------------------

interface NotificationContext {
  project_name: string;
  project_type: string;
  git_branch: string;
  has_changes: boolean;
  working_directory: string;
  recent_actions: string[];
  claude_task: string | null;
  file_stats: Record<string, unknown> | null;
  timestamp: Date;
}

interface GitInfo {
  branch: string;
  has_changes: boolean;
  changes: { added: number; modified: number; deleted: number };
}

function git(...args: string[]): string {
  const res = spawnSync("git", args, { encoding: "utf-8", timeout: 5000 });
  if (res.status !== 0) throw new Error(res.stderr || "git error");
  return res.stdout.trim();
}

function getGitInfo(cwd: string): GitInfo {
  try {
    const branch = git("-C", cwd, "rev-parse", "--abbrev-ref", "HEAD");
    const status = git("-C", cwd, "status", "--porcelain");
    const changes = { added: 0, modified: 0, deleted: 0 };
    for (const line of status.split("\n").filter(Boolean)) {
      if (line.startsWith("A")) changes.added++;
      else if (line.startsWith("M")) changes.modified++;
      else if (line.startsWith("D")) changes.deleted++;
    }
    return { branch, has_changes: status.trim().length > 0, changes };
  } catch {
    return { branch: "not-a-git-repo", has_changes: false, changes: { added: 0, modified: 0, deleted: 0 } };
  }
}

function getNodeProjectType(pkgPath: string): string {
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8")) as unknown as { name?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if ("next" in deps) return "Next.js";
    if ("react" in deps) return "React";
    if ("vue" in deps) return "Vue.js";
    if ("@angular/core" in deps) return "Angular";
    if ("express" in deps) return "Express.js";
    return `Node.js (${pkg.name ?? "Unknown"})`;
  } catch {
    return "Node.js";
  }
}

function detectProjectType(cwd: string): string {
  const checks: [string, string | ((p: string) => string)][] = [
    ["requirements.txt", "Python"],
    ["setup.py", "Python Package"],
    ["pyproject.toml", "Python (Poetry/Modern)"],
    ["package.json", getNodeProjectType],
    ["composer.json", "PHP/Laravel"],
    ["Cargo.toml", "Rust"],
    ["go.mod", "Go"],
    ["pom.xml", "Java (Maven)"],
    ["build.gradle", "Java (Gradle)"],
    ["Gemfile", "Ruby"],
    ["mix.exs", "Elixir"],
  ];
  for (const [file, typeOrFn] of checks) {
    const full = join(cwd, file);
    if (existsSync(full)) {
      return typeof typeOrFn === "function" ? typeOrFn(full) : typeOrFn;
    }
  }
  return "Unknown";
}

function getFileStats(cwd: string): Record<string, unknown> | null {
  try {
    const ignoreDirs = new Set(["node_modules", "__pycache__", "venv", ".git"]);
    let totalFiles = 0, totalDirs = 0;
    const extensions: Record<string, number> = {};

    function walk(dir: string): void {
      let entries: string[];
      try { entries = readdirSync(dir); } catch { return; }
      for (const entry of entries) {
        if (entry.startsWith(".") || ignoreDirs.has(entry)) continue;
        const full = join(dir, entry);
        try {
          const st = statSync(full);
          if (st.isDirectory()) { totalDirs++; walk(full); }
          else { totalFiles++; const ext = extname(entry).toLowerCase(); if (ext) extensions[ext] = (extensions[ext] ?? 0) + 1; }
        } catch { /* skip */ }
      }
    }
    walk(cwd);

    const topExtensions = Object.fromEntries(
      Object.entries(extensions).sort((a, b) => b[1] - a[1]).slice(0, 5)
    );
    return { total_files: totalFiles, total_dirs: totalDirs, top_extensions: topExtensions };
  } catch (e) {
    log("ERROR", `Error getting file stats: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

function getRecentActions(cwd: string): string[] {
  const f = join(cwd, ".claude", "action_log.json");
  if (existsSync(f)) {
    try {
      const actions = JSON.parse(readFileSync(f, "utf-8")) as string[];
      return actions.slice(-5);
    } catch { /* ignore */ }
  }
  return [];
}

function getClaudeTask(cwd: string): string | null {
  const f = join(cwd, ".claude", "current_task.txt");
  if (existsSync(f)) {
    try { return readFileSync(f, "utf-8").trim(); } catch { /* ignore */ }
  }
  return null;
}

function getProjectContext(gatherFileStats = false, gatherActions = false): NotificationContext {
  const cwd = process.cwd();
  const gitInfo = getGitInfo(cwd);
  return {
    project_name: cwd.split(/[/\\]/).pop() ?? cwd,
    project_type: detectProjectType(cwd),
    git_branch: gitInfo.branch,
    has_changes: gitInfo.has_changes,
    working_directory: cwd,
    recent_actions: gatherActions ? getRecentActions(cwd) : [],
    claude_task: getClaudeTask(cwd),
    file_stats: gatherFileStats ? getFileStats(cwd) : null,
    timestamp: new Date(),
  };
}

// ---------------------------------------------------------------------------
// Conversation Session
// ---------------------------------------------------------------------------

interface Message { role: "user" | "assistant"; content: string; }

interface ConversationSession {
  session_id: string;
  start_time: Date;
  messages: Message[];
  context: NotificationContext;
  current_step: number;
  metadata: Record<string, unknown>;
}

function isExpired(session: ConversationSession, timeoutSeconds: number): boolean {
  return (Date.now() - session.start_time.getTime()) / 1000 > timeoutSeconds;
}

// ---------------------------------------------------------------------------
// Telegram Bot API (raw fetch — no library dependency)
// ---------------------------------------------------------------------------

const TELEGRAM_API = `https://api.telegram.org/bot${config.telegram.bot_token}`;

async function tgPost(method: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`${TELEGRAM_API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json() as { ok: boolean; description?: string; result: unknown };
  if (!json.ok) throw new Error(`Telegram API error: ${json.description ?? method}`);
  return json.result;
}

async function sendMessage(chatId: string, text: string, replyMarkup?: unknown): Promise<{ message_id: number }> {
  const body: Record<string, unknown> = { chat_id: chatId, text, parse_mode: "HTML" };
  if (replyMarkup) body.reply_markup = replyMarkup;
  return tgPost("sendMessage", body) as Promise<{ message_id: number }>;
}

async function editMessageText(chatId: string, messageId: number, text: string): Promise<void> {
  await tgPost("editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML" });
}

async function answerCallbackQuery(callbackQueryId: string): Promise<void> {
  await tgPost("answerCallbackQuery", { callback_query_id: callbackQueryId });
}

async function getUpdates(offset?: number, timeout = 10): Promise<TgUpdate[]> {
  const body: Record<string, unknown> = { timeout, allowed_updates: ["callback_query"] };
  if (offset !== undefined) body.offset = offset;
  return tgPost("getUpdates", body) as Promise<TgUpdate[]>;
}

interface TgUpdate {
  update_id: number;
  callback_query?: {
    id: string;
    data: string;
    message: { message_id: number; text: string };
  };
}

// ---------------------------------------------------------------------------
// Retry helper
// ---------------------------------------------------------------------------

async function withRetry<T>(fn: () => Promise<T>, maxAttempts: number, delayMs: number): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      log("ERROR", `Attempt ${attempt}/${maxAttempts} failed: ${err instanceof Error ? err.message : String(err)}`);
      if (attempt < maxAttempts) await sleep(delayMs * attempt);
    }
  }
  throw lastErr;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// Message Formatting
// ---------------------------------------------------------------------------

function formatMessage(message: string, context: NotificationContext): string {
  const lines = ["🤖 <b>Claude Code Notification</b>\n"];

  if (context.project_name) lines.push(`📁 Project: <b>${context.project_name}</b>`);
  if (context.project_type !== "Unknown") lines.push(`🔧 Type: ${context.project_type}`);

  if (context.git_branch && context.git_branch !== "not-a-git-repo") {
    const icon = context.has_changes ? "🔴" : "🟢";
    lines.push(`🌿 Branch: ${context.git_branch} ${icon}`);
  }

  if (context.claude_task) lines.push(`📋 Task: ${context.claude_task}`);

  if (context.file_stats) {
    const s = context.file_stats as { total_files?: number; total_dirs?: number };
    lines.push(`📊 Files: ${s.total_files ?? 0} in ${s.total_dirs ?? 0} directories`);
  }

  if (context.recent_actions.length > 0) {
    lines.push("\n🕒 Recent Actions:");
    for (const a of context.recent_actions.slice(-3)) lines.push(`  • ${a}`);
  }

  lines.push(`\n💬 ${message}`);
  lines.push(`\n🕐 ${context.timestamp.toISOString().replace("T", " ").slice(0, 19)}`);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Notification Manager
// ---------------------------------------------------------------------------

async function pollForResponse(messageId: number, timeoutSeconds: number): Promise<string | null> {
  const chatId = config.telegram.chat_id;
  const deadline = Date.now() + timeoutSeconds * 1000;

  while (Date.now() < deadline) {
    try {
      const updates = await getUpdates(undefined, 10);
      for (const update of updates) {
        const cq = update.callback_query;
        if (cq?.message.message_id === messageId) {
          const response = cq.data;
          await answerCallbackQuery(cq.id);
          await editMessageText(
            chatId,
            messageId,
            `${cq.message.text}\n\n✅ You selected: ${response}`
          );
          // advance update offset so this isn't re-processed
          await getUpdates(update.update_id + 1, 0);
          return response;
        }
      }
      await sleep(1000);
    } catch (e) {
      log("ERROR", `Error polling for response: ${e instanceof Error ? e.message : String(e)}`);
      await sleep(2000);
    }
  }
  return null;
}

async function sendInteractive(text: string, options: string[]): Promise<string | null> {
  const keyboard = options.map((opt) => [{ text: opt, callback_data: opt }]);
  const msg = await sendMessage(config.telegram.chat_id, text, { inline_keyboard: keyboard });
  return pollForResponse(msg.message_id, config.notifications.timeout);
}

async function sendNotification(
  message: string,
  ctx: NotificationContext,
  interactive: boolean,
  options: string[]
): Promise<string | null> {
  const formatted = formatMessage(message, ctx);

  const doSend = async () => {
    if (interactive && options.length > 0) {
      return sendInteractive(formatted, options);
    }
    await sendMessage(config.telegram.chat_id, formatted);
    return null;
  };

  if (config.notifications.retry.enabled) {
    return withRetry(doSend, config.notifications.retry.max_attempts, config.notifications.retry.delay * 1000);
  }
  return doSend();
}

// ---------------------------------------------------------------------------
// High-level entry points
// ---------------------------------------------------------------------------

async function sendSimpleNotification(message: string): Promise<void> {
  const ctx = getProjectContext();
  await sendNotification(message, ctx, false, []);
}

async function sendInteractiveNotification(
  question: string,
  options: string[],
  timeout?: number
): Promise<string | null> {
  if (timeout) config.notifications.timeout = timeout;
  const ctx = getProjectContext();
  const response = await sendNotification(question, ctx, true, options);

  if (response) {
    const responseFile = join(process.cwd(), config.response_handling.response_file);
    writeFileSync(
      responseFile,
      JSON.stringify({ response, timestamp: new Date().toISOString(), question }, null, 2)
    );
    log("INFO", `Response saved to ${responseFile}`);
  }
  return response;
}

// ---------------------------------------------------------------------------
// Conversation Manager
// ---------------------------------------------------------------------------

const activeSessions = new Map<string, ConversationSession>();

async function startConversation(initialMessage: string, sessionId?: string): Promise<string> {
  const id = sessionId ?? `session_${Date.now()}`;
  const ctx = getProjectContext();
  const session: ConversationSession = {
    session_id: id,
    start_time: new Date(),
    messages: [{ role: "assistant", content: initialMessage }],
    context: ctx,
    current_step: 0,
    metadata: {},
  };
  activeSessions.set(id, session);

  const response = await sendNotification(initialMessage, ctx, true, []);
  if (response) session.messages.push({ role: "user", content: response });

  // Persist session id for future invocations
  const claudeDir = join(process.cwd(), ".claude");
  mkdirSync(claudeDir, { recursive: true });
  writeFileSync(join(claudeDir, "active_session.txt"), id);

  return id;
}

async function _continueConversation(sessionId: string, message: string, options: string[] = []): Promise<string | null> {
  const session = activeSessions.get(sessionId);
  if (!session) { log("ERROR", `Session ${sessionId} not found`); return null; }
  if (isExpired(session, config.conversation.session_timeout)) {
    log("INFO", `Session ${sessionId} expired`);
    activeSessions.delete(sessionId);
    return null;
  }
  session.messages.push({ role: "assistant", content: message });
  const response = await sendNotification(message, session.context, options.length > 0, options);
  if (response) session.messages.push({ role: "user", content: response });
  return response;
}

function _endConversation(sessionId: string): void {
  const session = activeSessions.get(sessionId);
  if (!session) return;
  if (config.conversation.store_history) {
    const dir = join(process.cwd(), ".claude", "conversation_history");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${sessionId}.json`), JSON.stringify(session, null, 2));
  }
  activeSessions.delete(sessionId);
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

interface CliArgs {
  message: string;
  interactive: boolean;
  options: string[];
  timeout?: number;
  conversation: boolean;
  sessionId?: string;
  debug: boolean;
}

function parseArgs(): CliArgs {
  const argv = process.argv.slice(2);
  const args: CliArgs = {
    message: "",
    interactive: false,
    options: [],
    conversation: false,
    debug: false,
  };

  let i = 0;
  // First positional = message
  if (argv[0] && !argv[0].startsWith("-")) {
    args.message = argv[0];
    i = 1;
  }

  while (i < argv.length) {
    const flag = argv[i];
    switch (flag) {
      case "--interactive":
      case "-i":
        args.interactive = true;
        break;
      case "--options":
      case "-o":
        while (i + 1 < argv.length) {
          const nextArg = argv[i + 1];
          if (!nextArg || nextArg.startsWith("-")) break;
          args.options.push(nextArg);
          i++;
        }
        break;
      case "--timeout":
      case "-t":
        args.timeout = parseInt(argv[++i] ?? "300", 10);
        break;
      case "--conversation":
      case "-c":
        args.conversation = true;
        break;
      case "--session-id":
      case "-s":
        args.sessionId = argv[++i];
        break;
      case "--debug":
      case "-d":
        args.debug = true;
        break;
      default:
        // Extra positional args appended to message
        if (flag && !flag.startsWith("-")) args.message += ` ${flag}`;
    }
    i++;
  }

  args.message = args.message.trim();
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs();

  if (!args.message) {
    process.stderr.write("Usage: notifier.ts <message> [--interactive] [--options opt1 opt2] [--timeout sec] [--conversation] [--session-id id] [--debug]\n");
    process.exit(1);
  }

  if (args.debug) {
    debugMode = true;
    config.logging.debug_mode = true;
  }

  if (!config.telegram.bot_token || !config.telegram.chat_id) {
    process.stderr.write("Error: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID must be set\n");
    process.exit(1);
  }

  try {
    if (args.conversation) {
      await startConversation(args.message, args.sessionId);
    } else if (args.interactive && args.options.length > 0) {
      await sendInteractiveNotification(args.message, args.options, args.timeout);
    } else {
      await sendSimpleNotification(args.message);
    }
  } catch (err) {
    log("ERROR", `Fatal: ${err instanceof Error ? err.message : String(err)}`);
    if (args.debug) console.error(err);
    process.exit(1);
  }
}

void main();
