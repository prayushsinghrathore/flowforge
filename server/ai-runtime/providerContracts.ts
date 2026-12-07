import type { AIProvider, AIProviderRequest } from "./types";

export const PROVIDER_CAPABILITIES = ["chat", "streaming", "structured_output", "json", "vision", "tool_calling"] as const;
export type ProviderCapability = typeof PROVIDER_CAPABILITIES[number];
export const PROVIDER_ACTIVATION_STATES = ["ready", "backend_credential_required", "disabled"] as const;
export type ProviderActivationState = typeof PROVIDER_ACTIVATION_STATES[number];
export type ProviderModel = Readonly<{ id: string; label: string; capabilities: readonly ProviderCapability[]; inputCostMicrosPerMillion: number; outputCostMicrosPerMillion: number; pricingAvailable?: boolean; contextWindow?: number; maxOutputTokens?: number }>;
export type ProviderDescriptor = Readonly<{ id: string; label: string; enabled: boolean; activation: ProviderActivationState; capabilities: readonly ProviderCapability[]; models: readonly ProviderModel[]; secretRequired: boolean }>;
export type ProviderSelection = Readonly<{ providerId: string; modelId: string; credentialReferenceId?: string }>;
export type ProviderFactory = Readonly<{ descriptor: ProviderDescriptor; create(): AIProvider | undefined; supports(modelId: string, capability: ProviderCapability): boolean }>;
export type ProviderUsageEstimate = Readonly<{ promptTokens: number; completionTokens: number; totalTokens: number; estimatedCostMicros: number }>;
export type ProviderSelectionIssue = Readonly<{ code: "AI_PROVIDER_UNKNOWN" | "AI_PROVIDER_DISABLED" | "AI_PROVIDER_MODEL_UNKNOWN" | "AI_PROVIDER_CAPABILITY_UNSUPPORTED"; message: string; capability?: ProviderCapability }>;

export function calculateProviderUsage(provider: AIProvider, request: AIProviderRequest, model: ProviderModel | undefined): ProviderUsageEstimate {
  const tokens = provider.estimateTokens(request); const promptTokens = Math.max(0, Math.trunc(tokens.input)); const completionTokens = Math.max(0, Math.trunc(tokens.output));
  const estimatedCostMicros = model ? Math.max(0, Math.round((promptTokens * model.inputCostMicrosPerMillion + completionTokens * model.outputCostMicrosPerMillion) / 1_000_000)) : 0;
  return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, estimatedCostMicros };
}
