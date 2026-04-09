import { MemoryError, logger } from "@buddy/shared";

const SUPERMEMORY_BASE = "https://api.supermemory.ai/v3";

export interface Memory {
  id?: string;
  content: string;
  metadata?: Record<string, string>;
}

export interface SearchResult {
  content: string;
  score: number;
  metadata?: Record<string, string>;
}

export class SupermemoryClient {
  constructor(private readonly apiKey: string) {}

  async store(userId: string, content: string, metadata?: Record<string, string>): Promise<void> {
    const res = await fetch(`${SUPERMEMORY_BASE}/memories`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        content,
        metadata: { userId, ...metadata },
      }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => res.statusText);
      logger.warn("SuperMemory store failed", { status: res.status, err });
    }
  }

  async search(userId: string, query: string, topK = 5): Promise<SearchResult[]> {
    const res = await fetch(`${SUPERMEMORY_BASE}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ query, metadata: { userId }, limit: topK }),
    });

    if (!res.ok) {
      logger.warn("SuperMemory search failed", { status: res.status });
      return [];
    }

    const responseJson: unknown = await res.json();
    const data = responseJson as { results: SearchResult[] };
    return data.results;
  }

  async deleteByUser(userId: string): Promise<void> {
    // SuperMemory bulk delete by metadata filter
    const res = await fetch(`${SUPERMEMORY_BASE}/memories`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ metadata: { userId } }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => res.statusText);
      throw new MemoryError(`SuperMemory delete failed: ${err}`);
    }
  }
}
