import type { ProviderId, ProviderConfig, ProviderResponse, TaskType } from "@buddy/shared";
import { ProviderError, logger } from "@buddy/shared";
import { KiloProvider } from "./kilo.js";
import { GeminiProvider } from "./gemini.js";
import { CopilotProvider } from "./copilot.js";
import { OpencodeProvider } from "./opencode.js";
import type { ProviderAdapter, ProviderCallOptions } from "./types.js";

export type { ProviderAdapter, ProviderCallOptions };
export { KiloProvider, GeminiProvider, CopilotProvider, OpencodeProvider };

// ─── Routing matrix ────────────────────────────────────────────────────────

interface RouteEntry { provider: ProviderId; model?: string }

const ROUTING_MATRIX: Record<TaskType, RouteEntry[]> = {
  quick:       [{ provider: "opencode" }, { provider: "gemini" }, { provider: "kilo" }],
  code:        [{ provider: "kilo" }, { provider: "gemini" }, { provider: "copilot", model: "gpt-5.1-mini" }],
  "dev-complex":[{ provider: "copilot", model: "gpt-4o" }, { provider: "copilot", model: "github/claude-sonnet-4.6" }, { provider: "kilo" }],
  analysis:    [{ provider: "copilot", model: "github/claude-sonnet-4.6" }, { provider: "copilot", model: "gpt-4o" }, { provider: "gemini" }],
  writing:     [{ provider: "copilot", model: "github/claude-sonnet-4.6" }, { provider: "copilot", model: "gpt-4o" }, { provider: "opencode" }],
  creative:    [{ provider: "copilot", model: "github/claude-sonnet-4.6" }, { provider: "gemini" }, { provider: "kilo" }],
  factual:     [{ provider: "gemini" }, { provider: "opencode" }, { provider: "kilo" }],
};

// ─── Provider registry ─────────────────────────────────────────────────────

function buildRegistry(cfg: ProviderConfig): Map<string, ProviderAdapter> {
  const reg = new Map<string, ProviderAdapter>();
  reg.set("kilo",                             new KiloProvider(cfg.kiloApiKey));
  reg.set("gemini",                           new GeminiProvider(cfg.geminiApiKey));
  reg.set("copilot:gpt-4o",                  new CopilotProvider(cfg.ghToken, "gpt-4o"));
  reg.set("copilot:gpt-5.1-mini",            new CopilotProvider(cfg.ghToken, "gpt-5.1-mini"));
  reg.set("copilot:github/claude-sonnet-4.6", new CopilotProvider(cfg.ghToken, "github/claude-sonnet-4.6"));
  reg.set("opencode",                         new OpencodeProvider(cfg.opencodeApiKey, cfg.opencodeBaseUrl));
  return reg;
}

function registryKey(entry: RouteEntry): string {
  if (entry.provider === "copilot" && entry.model) {
    return `copilot:${entry.model}`;
  }
  return entry.provider;
}

// ─── Main exported function ────────────────────────────────────────────────

export async function callProvider(
  taskType: TaskType,
  opts: ProviderCallOptions,
  cfg: ProviderConfig,
  providerOverride?: ProviderId,
): Promise<ProviderResponse> {
  const registry = buildRegistry(cfg);

  // Build fallback chain from routing matrix; override just moves primary to front.
  let chain = [...(ROUTING_MATRIX[taskType] ?? ROUTING_MATRIX.quick)];
  if (providerOverride) {
    const idx = chain.findIndex((e) => e.provider === providerOverride);
    if (idx > 0) {
      const [removed] = chain.splice(idx, 1);
      if (removed !== undefined) chain = [removed, ...chain];
    }
  }

  let lastErr: unknown;
  for (const entry of chain) {
    const key = registryKey(entry);
    const adapter = registry.get(key);
    if (!adapter) continue;

    try {
      logger.info("Calling provider", { key, taskType });
      return await adapter.call(opts);
    } catch (err) {
      logger.warn("Provider failed, trying next fallback", { key, error: String(err) });
      lastErr = err;
    }
  }

  throw new ProviderError("all", `All providers failed for task '${taskType}': ${String(lastErr)}`);
}

