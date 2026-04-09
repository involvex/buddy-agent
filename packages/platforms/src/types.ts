import type { IncomingMessage, ProviderResponse } from "@buddy/shared";

/** Minimal interface each platform adapter must implement. */
export interface PlatformAdapter {
  readonly platform: string;

  /** Parse a raw incoming webhook payload into a unified IncomingMessage. */
  parseIncoming(payload: unknown): IncomingMessage | null;

  /** Send a reply back to the originating chat. */
  sendReply(msg: IncomingMessage, response: ProviderResponse | string): Promise<void>;
}
