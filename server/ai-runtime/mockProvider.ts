import type { ExecutionIssue } from "@flowforge/common";
import { mockValueForSchema } from "./structuredOutput";
import type { AIProvider, AIProviderRequest, ProviderResult, ProviderStreamChunk } from "./types";

function stableHash(value: string) { let hash = 2166136261; for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); } return (hash >>> 0).toString(16).padStart(8, "0"); }
function countTokens(value: string) { return value.trim() ? (value.trim().match(/\S+/g) ?? []).length : 0; }

export class MockProvider implements AIProvider {
  readonly id = "mock";
  validate(request: AIProviderRequest): readonly ExecutionIssue[] {
    const issues: ExecutionIssue[] = [];
    if (request.model !== "mock-deterministic-v1") issues.push({ code: "AI_PROVIDER_MODEL_UNSUPPORTED", message: "Mock provider supports only 'mock-deterministic-v1'" });
    if (!Number.isFinite(request.temperature) || request.temperature < 0 || request.temperature > 1) issues.push({ code: "AI_PROVIDER_TEMPERATURE_INVALID", message: "Temperature must be between 0 and 1" });
    if (!Number.isInteger(request.maxTokens) || request.maxTokens < 1 || request.maxTokens > 4096) issues.push({ code: "AI_PROVIDER_MAX_TOKENS_INVALID", message: "Max tokens must be between 1 and 4096" });
    if (!Number.isInteger(request.timeoutMs) || request.timeoutMs < 100 || request.timeoutMs > 60000) issues.push({ code: "AI_PROVIDER_TIMEOUT_INVALID", message: "Timeout must be between 100 and 60000 milliseconds" });
    return issues;
  }
  estimateTokens(request: AIProviderRequest) { const input = countTokens(`${request.systemPrompt}\n${request.userPrompt}`); return { input, output: Math.min(request.maxTokens, Math.max(8, Math.ceil(input / 2))) }; }
  estimateCost(_request: AIProviderRequest) { return 0; }
  metadata() { return { deterministic: true, externalNetwork: false, adapter: "mock-provider-v1" }; }
  async execute(request: AIProviderRequest): Promise<ProviderResult> {
    const issues = this.validate(request); if (issues.length) throw new Error(issues.map(issue => issue.message).join(" · "));
    const fingerprint = stableHash(`${request.model}\n${request.systemPrompt}\n${request.userPrompt}\n${request.temperature}\n${request.maxTokens}`);
    const tokens = this.estimateTokens(request); const simulatedLatencyMs = 12 + (Number.parseInt(fingerprint.slice(0, 2), 16) % 48);
    const completion = request.responseSchema ? JSON.stringify(request.forceInvalidStructuredOutput ? "mock-invalid-structured-output" : mockValueForSchema(request.responseSchema, fingerprint)) : `Mock completion ${fingerprint}: ${request.userPrompt.trim() || "(empty prompt)"}`;
    return { completion, estimatedInputTokens: tokens.input, estimatedOutputTokens: tokens.output, simulatedLatencyMs, metadata: { ...this.metadata(), fingerprint, dryRun: request.dryRun, structuredOutput: Boolean(request.responseSchema) } };
  }
  async *stream(request: AIProviderRequest): AsyncIterable<ProviderStreamChunk> { const result = await this.execute(request); for (const part of result.completion.split(/(\s+)/).filter(Boolean)) yield { kind: "token", text: part }; yield { kind: "completed", result }; }
}
