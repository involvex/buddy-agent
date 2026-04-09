export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  score?: number;
}

/**
 * Fetch live web search results.
 * Primary:  Tavily  (https://docs.tavily.com)    — AI-optimised, 1000 req/month free
 * Fallback: Exa     (https://docs.exa.ai)        — neural search, 1000 req/month free
 * Returns an empty array when no keys are provided or both fail.
 */
export async function webSearch(
  query: string,
  tavilyApiKey?: string,
  exaApiKey?: string,
): Promise<WebSearchResult[]> {
  if (tavilyApiKey) {
    try {
      return await searchTavily(query, tavilyApiKey);
    } catch {
      // Tavily failed — try Exa fallback
    }
  }
  if (exaApiKey) {
    try {
      return await searchExa(query, exaApiKey);
    } catch {
      // Exa also failed
    }
  }
  return [];
}

// ─── Tavily ─────────────────────────────────────────────────────────────────

interface TavilyResponse {
  results: { title: string; url: string; content: string; score?: number }[];
  answer?: string;
}

async function searchTavily(query: string, apiKey: string): Promise<WebSearchResult[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: 5,
      include_answer: true,
    }),
  });

  if (!res.ok) throw new Error(`Tavily ${res.status}: ${await res.text().catch(() => "")}`);

  const responseJson: unknown = await res.json();
  const data = responseJson as TavilyResponse;

  return data.results.map((r) => ({
    title: r.title,
    url: r.url,
    snippet: r.content.slice(0, 400),
    score: r.score,
  }));
}

// ─── Exa ─────────────────────────────────────────────────────────────────────

interface ExaResponse {
  results: { title: string; url: string; text?: string; score?: number }[];
}

async function searchExa(query: string, apiKey: string): Promise<WebSearchResult[]> {
  const res = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      numResults: 5,
      useAutoprompt: true,
      contents: { text: { maxCharacters: 400 } },
    }),
  });

  if (!res.ok) throw new Error(`Exa ${res.status}: ${await res.text().catch(() => "")}`);

  const responseJson: unknown = await res.json();
  const data = responseJson as ExaResponse;

  return data.results.map((r) => ({
    title: r.title ?? r.url,
    url: r.url,
    snippet: (r.text ?? "").slice(0, 400),
    score: r.score,
  }));
}
