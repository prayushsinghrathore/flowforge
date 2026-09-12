export const NORMALIZED_PROVIDER_ERROR_CODES = ["AI_PROVIDER_AUTHENTICATION", "AI_PROVIDER_RATE_LIMIT", "AI_PROVIDER_QUOTA", "AI_PROVIDER_TIMEOUT", "AI_PROVIDER_NETWORK", "AI_PROVIDER_UNAVAILABLE", "AI_PROVIDER_CONTENT_FILTER", "AI_PROVIDER_CONTEXT_LENGTH", "AI_PROVIDER_INTERNAL"] as const;
export type NormalizedProviderErrorCode = typeof NORMALIZED_PROVIDER_ERROR_CODES[number];

export class NormalizedProviderError extends Error {
  constructor(public readonly code: NormalizedProviderErrorCode, message: string, public readonly retryable: boolean, public readonly providerStatus?: number) { super(message); this.name = "NormalizedProviderError"; }
}

export function normalizeProviderError(input: unknown): NormalizedProviderError {
  if (input instanceof NormalizedProviderError) return input;
  const status = typeof input === "object" && input && "status" in input && typeof (input as { status?: unknown }).status === "number" ? (input as { status: number }).status : undefined;
  const message = input instanceof Error ? input.message : "Provider request failed";
  if (status === 401 || status === 403) return new NormalizedProviderError("AI_PROVIDER_AUTHENTICATION", "Provider authentication failed", false, status);
  if (status === 429) return new NormalizedProviderError("AI_PROVIDER_RATE_LIMIT", "Provider rate limit was reached", true, status);
  if (status === 402) return new NormalizedProviderError("AI_PROVIDER_QUOTA", "Provider quota was exceeded", false, status);
  if (status === 408 || status === 504 || /timeout|aborted/i.test(message)) return new NormalizedProviderError("AI_PROVIDER_TIMEOUT", "Provider request timed out", true, status);
  if (status === 413 || /context length|maximum context/i.test(message)) return new NormalizedProviderError("AI_PROVIDER_CONTEXT_LENGTH", "Provider context length limit was exceeded", false, status);
  if (status === 503 || status === 502 || status === 529) return new NormalizedProviderError("AI_PROVIDER_UNAVAILABLE", "Provider is temporarily unavailable", true, status);
  if (status && status >= 500) return new NormalizedProviderError("AI_PROVIDER_INTERNAL", "Provider internal error", true, status);
  if (/content.?filter|safety|refusal/i.test(message)) return new NormalizedProviderError("AI_PROVIDER_CONTENT_FILTER", "Provider content filter prevented completion", false, status);
  if (/network|fetch failed|socket|connect/i.test(message)) return new NormalizedProviderError("AI_PROVIDER_NETWORK", "Provider network request failed", true, status);
  return new NormalizedProviderError("AI_PROVIDER_INTERNAL", "Provider request failed", true, status);
}
