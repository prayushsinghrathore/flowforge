import type { AiProviderSettingsRepository, AiProviderUsageRepository } from "./repository";
import type { AiProviderUsageRecord, WorkspaceAiProviderSettings } from "./types";

const settings = new Map<string, WorkspaceAiProviderSettings>();
const usage = new Map<string, AiProviderUsageRecord[]>();

export const memoryAiProviderSettingsRepository: AiProviderSettingsRepository = {
  async find(workspaceId) { return settings.get(workspaceId); },
  async save(input) { const now = new Date().toISOString(); const value = { ...input, createdAt: settings.get(input.workspaceId)?.createdAt ?? now, updatedAt: now }; settings.set(input.workspaceId, value); return value; },
};

export const memoryAiProviderUsageRepository: AiProviderUsageRepository = {
  async record(input) { const value = { ...input, createdAt: new Date().toISOString() }; usage.set(input.workspaceId, [...(usage.get(input.workspaceId) ?? []), value]); return value; },
  async list(workspaceId, since) { return (usage.get(workspaceId) ?? []).filter(value => new Date(value.createdAt) >= since); },
};
