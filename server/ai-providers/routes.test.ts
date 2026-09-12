import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import express, { type Express } from "express";
import { describe, expect, it } from "vitest";
import { identityApiErrorHandler } from "../identity/errorHandler";
import type { OperationsEventInput, OperationsEventWriter } from "../operations/types";
import { aiProviderApiErrorHandler, createAiProviderRouter } from "./routes";
import { AiProviderSettingsService, AiProviderUsageService } from "./service";
import type { AiProviderSettingsRepository, AiProviderUsageRepository } from "./repository";
import type { AiProviderUsageRecord, WorkspaceAiProviderSettings } from "./types";

const workspaceId = "workspace-ai-provider";
function settingsRepository(): AiProviderSettingsRepository { let value: WorkspaceAiProviderSettings | undefined; return { find: async () => value, save: async input => (value = { ...input, createdAt: value?.createdAt ?? "2026-08-26T00:00:00.000Z", updatedAt: "2026-08-26T00:01:00.000Z" }) }; }
function usageRepository(): AiProviderUsageRepository { const values: AiProviderUsageRecord[] = []; return { record: async input => { const value = { ...input, createdAt: "2026-08-26T00:00:00.000Z" }; values.push(value); return value; }, list: async workspace => values.filter(value => value.workspaceId === workspace) }; }
function appWith(events: OperationsEventInput[]) {
  const settings = new AiProviderSettingsService(settingsRepository(), { approvedReference: async (_workspace: string, id: string) => id === "approved-reference" ? { id } : undefined } as never); const usage = new AiProviderUsageService(usageRepository()); const eventWriter: OperationsEventWriter = { async emit(event) { events.push(event); } }; const app = express(); app.use(express.json()); app.use("/api/v1/ai-providers", createAiProviderRouter(settings, usage, { guards: [(request, _response, next) => { const role = request.get("x-test-role") as "owner" | "admin" | "editor" | "viewer" | undefined; request.identity = { user: { id: 7 } } as never; request.activeWorkspace = { id: request.get("x-test-workspace") ?? workspaceId, name: "Provider test", slug: "provider-test", ownerId: 7, role: role ?? "owner", timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: "2026-08-26T00:00:00.000Z", updatedAt: "2026-08-26T00:00:00.000Z" }; next(); }], eventWriter })); app.use(aiProviderApiErrorHandler); app.use(identityApiErrorHandler); return app;
}
async function request(app: Express, method: string, path: string, body?: unknown, role = "owner", activeWorkspace = workspaceId) { const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo; try { const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), "x-test-role": role, "x-test-workspace": activeWorkspace }, body: body ? JSON.stringify(body) : undefined }); return { status: response.status, body: await response.json().catch(() => undefined) }; } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); } }

describe("Phase 5C provider routes", () => {
  it("keeps registry and usage workspace-scoped while reserving policy changes for owners", async () => {
    const events: OperationsEventInput[] = []; const app = appWith(events); const root = `/api/v1/ai-providers/workspaces/${workspaceId}`; const mockPolicy = { defaultProvider: "mock", defaultModel: "mock-deterministic-v1", temperature: 0, maxTokens: 256, executionTimeoutMs: 5000, dailyTokenQuota: 0, monthlyCostQuotaMicros: 0 };
    expect((await request(app, "GET", "/api/v1/ai-providers/registry", undefined, "viewer")).body.providers).toEqual(expect.arrayContaining([expect.objectContaining({ id: "openai", secretRequired: true })]));
    expect((await request(app, "PUT", `${root}/settings`, mockPolicy, "editor")).status).toBe(403);
    expect((await request(app, "GET", `${root}/settings`, undefined, "viewer", "other-workspace")).status).toBe(403);
    expect((await request(app, "PUT", `${root}/settings`, { ...mockPolicy, defaultProvider: "openai", defaultModel: "gpt-5.6-luna" })).body).toMatchObject({ error: { code: "AI_PROVIDER_SETTINGS_VALIDATION_ERROR", issues: expect.arrayContaining(["A workspace-approved credential reference is required for the selected provider"]) } });
    const saved = await request(app, "PUT", `${root}/settings`, mockPolicy);
    expect(saved).toMatchObject({ status: 200, body: { settings: { defaultProvider: "mock", defaultModel: "mock-deterministic-v1" } } });
    expect(events[0]).toMatchObject({ action: "ai_provider_settings.updated", metadata: { defaultProvider: "mock", defaultModel: "mock-deterministic-v1", configuredCredentialReference: false } });
    expect(events[0]?.metadata).not.toHaveProperty("credentialReferenceId");
    expect(await request(app, "GET", `${root}/usage`, undefined, "viewer")).toMatchObject({ status: 200, body: { summary: { totalRequests: 0, totalTokens: 0 } } });
    expect(await request(app, "GET", `${root}/governance`, undefined, "viewer")).toMatchObject({ status: 200, body: { governance: { quota: { dailyTokenUsed: 0, monthlyCostUsedMicros: 0 }, health: [] } } });
  });
});
