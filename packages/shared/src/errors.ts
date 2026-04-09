export class BuddyError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public override readonly cause?: unknown,
  ) {
    super(message);
    this.name = "BuddyError";
  }
}

export class ProviderError extends BuddyError {
  constructor(
    public readonly provider: string,
    message: string,
    cause?: unknown,
  ) {
    super(message, "PROVIDER_ERROR", cause);
    this.name = "ProviderError";
  }
}

export class RateLimitError extends BuddyError {
  constructor(message = "Rate limit exceeded") {
    super(message, "RATE_LIMIT");
    this.name = "RateLimitError";
  }
}

export class ValidationError extends BuddyError {
  constructor(message: string) {
    super(message, "VALIDATION_ERROR");
    this.name = "ValidationError";
  }
}

export class MemoryError extends BuddyError {
  constructor(message: string, cause?: unknown) {
    super(message, "MEMORY_ERROR", cause);
    this.name = "MemoryError";
  }
}
