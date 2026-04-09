// ─── Task classification types ─────────────────────────────────────────────

export type TaskType =
  | "quick"
  | "code"
  | "dev-complex"
  | "analysis"
  | "writing"
  | "creative"
  | "factual";

export type ProviderId = "kilo" | "gemini" | "copilot" | "opencode";

export type CopilotModel = "gpt-4o" | "gpt-5.1-mini" | "github/claude-sonnet-4.6";

export type Platform = "telegram" | "discord" | "slack" | "whatsapp" | "cli";

// ─── Conversation / message types ──────────────────────────────────────────

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface IncomingMessage {
  platform: Platform;
  userId: string;        // platform-specific user id
  chatId: string;        // where to reply (chat / channel / thread)
  text: string;
  messageId?: string;
  threadId?: string;
  timestamp: number;
  displayName?: string;  // human-readable sender name (set by platform adapters)
  meta?: Record<string, string>; // platform-specific metadata (discord token, slack responseUrl, etc.)
  raw?: unknown;         // original platform payload
}

export interface ProviderResponse {
  content: string;
  provider: ProviderId;
  model: string;
  tokensInput?: number;
  tokensOutput?: number;
  latencyMs?: number;
}

// ─── Agent Durable-Object state ────────────────────────────────────────────

export interface UserPreferences {
  preferredProvider?: ProviderId;
  budgetMode?: "tight" | "normal" | "max-quality";
  taskOverrides?: Partial<Record<TaskType, ProviderId>>;
  timezone?: string;
  language?: string;
}

export interface BuddyState {
  userId: string;
  displayName?: string;
  preferences: UserPreferences;
  activeConvId?: string;
  lastActive?: number;
}

// ─── Provider config (passed from Env to adapters) ─────────────────────────

export interface ProviderConfig {
  kiloApiKey: string;
  geminiApiKey: string;
  ghToken: string;
  opencodeApiKey: string;
  opencodeBaseUrl?: string;    // defaults to https://api.opencode.dev/v1 if not set
  searchApiKey?: string;       // Tavily API key for web search (primary)
  exaApiKey?: string;          // Exa API key for web search (fallback)
}
