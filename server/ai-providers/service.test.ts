import { describe, expect, it } from "vitest";
import { AiProviderSettingsService, AiProviderUsageService } from "./service";
import type { AiProviderSettingsRepository, AiProviderUsageRepository } from "./repository";
import type { AiProviderUsageRecord, WorkspaceAiProviderSettings } from "./types";
import { ANTHROPIC_HAIKU_4_5_MODEL } from "../ai-runtime/providerRegistry";

const workspaceId = "workspace-provider";
function settingsRepository(): AiProviderSettingsRepository { let current: WorkspaceAiProviderSettings | undefined; return { find: async () => current, save: async value => (current = { ...value, createdAt: current?.createdAt ?? "2026-08-26T00:00:00.000Z", updatedAt: "2026-08-26T00:01:00.000Z" }) }; }
function usageRepository(): AiProviderUsageRepository { const records: AiProviderUsageRecord[] = []; return { record: async value => { const record = { ...value, createdAt: new Date().toISOString() }; records.push(record); return record; }, list: async () => records }; }
const mockPolicy = { defaultProvider: "mock", defaultModel: "mock-deterministic-v1", temperature: 0, maxTokens: 256, executionTimeoutMs: 5000, dailyTokenQuota: 0, monthlyCostQuotaMicros: 0, perMinuteRequestLimit: 0 };

describe("Phase 5C workspace provider services", () => {
  it("keeps provider defaults tenant-scoped and requires an approved reference for a real provider", async () => {
    const settings = new AiProviderSettingsService(settingsRepository(), { approvedReference: async () => undefined } as never);
    expect(await settings.get(workspaceId)).toMatchObject(mockPolicy);
    await expect(settings.update(workspaceId, { ...mockPolicy, defaultProvider: "openai", defaultModel: "gpt-5.6-luna", credentialReferenceId: "missing" })).rejects.toMatchObject({ issues: expect.arrayContaining(["The selected credential reference is not approved in this workspace"]) });
    const saved = await settings.update(workspaceId, mockPolicy);
    expect(saved).toMatchObject({ workspaceId, ...mockPolicy });
    await expect(settings.update(workspaceId, { ...mockPolicy, secret: "never" })).rejects.toMatchObject({ issues: expect.arrayContaining(["secret is not an allowed provider setting"]) });
  });

  it("aggregates workspace-local usage without retaining prompts or provider payloads", async () => {
    const usage = new AiProviderUsageService(usageRepository());
    await usage.record({ workspaceId, workflowId: "workflow-1", executionId: "execution-1", nodeId: "llm", providerId: "mock", modelId: "mock-deterministic-v1", status: "succeeded", promptTokens: 4, completionTokens: 3, totalTokens: 7, estimatedCostMicros: 0, durationMs: 12, retryCount: 0, fallbackIndex: 0 });
    await usage.record({ workspaceId, workflowId: "workflow-1", executionId: "execution-2", nodeId: "llm", providerId: "openai", modelId: "gpt-5.6-luna", status: "failed", promptTokens: 2, completionTokens: 0, totalTokens: 2, estimatedCostMicros: 1, durationMs: 40, retryCount: 1, fallbackIndex: 0, errorCode: "AI_PROVIDER_RATE_LIMIT" });
    expect(await usage.summary(workspaceId)).toMatchObject({ totalRequests: 2, succeededRequests: 1, failedRequests: 1, totalTokens: 9, estimatedCostMicros: 1, averageDurationMs: 26, byProvider: expect.arrayContaining([expect.objectContaining({ providerId: "mock", requests: 1 }), expect.objectContaining({ providerId: "openai", failures: 1 })]) });
  });

  it("derives quota posture and rate-limit health from tenant-local usage before projected provider work", async () => {
    const usage = new AiProviderUsageService(usageRepository());
    await usage.record({ workspaceId, workflowId: "workflow-1", executionId: "execution-1", nodeId: "llm", providerId: "openai", modelId: "gpt-5.6-luna", status: "failed", promptTokens: 3, completionTokens: 4, totalTokens: 7, estimatedCostMicros: 8, durationMs: 10, retryCount: 0, fallbackIndex: 0, errorCode: "AI_PROVIDER_RATE_LIMIT" });
    const policy = { id: "policy", workspaceId, ...mockPolicy, dailyTokenQuota: 10, monthlyCostQuotaMicros: 9, createdAt: "", updatedAt: "" };
    await expect(usage.governance(workspaceId, policy)).resolves.toMatchObject({ quota: { dailyTokenUsed: 7, dailyTokenRemaining: 3, monthlyCostUsedMicros: 8, monthlyCostRemainingMicros: 1 }, health: [expect.objectContaining({ providerId: "openai", state: "unavailable", rateLimited: 1 })], fallback: { state: "not_configured" } });
    await expect(usage.assertWithinQuota(workspaceId, policy, { totalTokens: 4, estimatedCostMicros: 0 })).rejects.toMatchObject({ code: "AI_PROVIDER_DAILY_TOKEN_QUOTA_EXCEEDED" });
    await expect(usage.assertWithinQuota(workspaceId, policy, { totalTokens: 1, estimatedCostMicros: 2 })).rejects.toMatchObject({ code: "AI_PROVIDER_MONTHLY_COST_QUOTA_EXCEEDED" });
  });

  it("enforces the configured per-minute request limit from tenant-local records without a provider probe", async () => {
    const usage = new AiProviderUsageService(usageRepository());
    await usage.record({ workspaceId, workflowId: "workflow-1", executionId: "execution-rate", nodeId: "llm", providerId: "mock", modelId: "mock-deterministic-v1", status: "succeeded", promptTokens: 1, completionTokens: 1, totalTokens: 2, estimatedCostMicros: 0, durationMs: 1, retryCount: 0, fallbackIndex: 0 });
    const policy = { id: "policy", workspaceId, ...mockPolicy, perMinuteRequestLimit: 1, createdAt: "", updatedAt: "" };
    await expect(usage.assertWithinRateLimit(workspaceId, policy)).rejects.toMatchObject({ code: "AI_PROVIDER_WORKSPACE_RATE_LIMIT_EXCEEDED" });
  });

  it("reports a configured Anthropic fallback as blocked while OpenAI-only mode is active", async () => {
    const usage = new AiProviderUsageService(usageRepository()); const policy = { id: "policy", workspaceId, ...mockPolicy, fallbackProvider: "anthropic", fallbackModel: ANTHROPIC_HAIKU_4_5_MODEL, createdAt: "", updatedAt: "" };
    await expect(usage.governance(workspaceId, policy)).resolves.toMatchObject({ fallback: { state: "blocked", message: "Provider is disabled" } });
  });

  it("blocks a pinned Anthropic fallback when its recent tenant-local health is unavailable", async () => {
    const usage = new AiProviderUsageService(usageRepository());
    await usage.record({ workspaceId, workflowId: "workflow-1", executionId: "execution-fallback-health", nodeId: "llm", providerId: "anthropic", modelId: ANTHROPIC_HAIKU_4_5_MODEL, status: "failed", promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostMicros: 0, durationMs: 1, retryCount: 0, fallbackIndex: 1, errorCode: "AI_PROVIDER_RATE_LIMIT" });
    const policy = { id: "policy", workspaceId, ...mockPolicy, fallbackProvider: "anthropic", fallbackModel: ANTHROPIC_HAIKU_4_5_MODEL, createdAt: "", updatedAt: "" };
    await expect(usage.governance(workspaceId, policy)).resolves.toMatchObject({ health: [expect.objectContaining({ providerId: "anthropic", state: "unavailable" })], fallback: { state: "blocked", message: "Fallback provider is unavailable based on recent tenant-local health signals" } });
  });
});
