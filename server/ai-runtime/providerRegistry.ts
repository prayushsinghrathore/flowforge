import { MockProvider } from "./mockProvider";
import { AnthropicMessagesProvider, OpenAiResponsesProvider } from "./openAiProvider";
import type { ProviderCapability, ProviderDescriptor, ProviderFactory, ProviderModel, ProviderSelection, ProviderSelectionIssue } from "./providerContracts";
import type { AIProvider } from "./types";

export const ANTHROPIC_HAIKU_4_5_MODEL = "claude-haiku-4-5-20251001";
export const ANTHROPIC_PROVIDER_ENABLED = process.env.FLOWFORGE_ANTHROPIC_ENABLED === "true" || Boolean(process.env.ANTHROPIC_API_KEY?.trim());
export const ANTHROPIC_FALLBACK_ENABLED = process.env.FLOWFORGE_ANTHROPIC_FALLBACK === "true";

const providers: readonly ProviderFactory[] = [
  { descriptor: { id: "mock", label: "Deterministic Mock", enabled: true, activation: "ready", secretRequired: false, capabilities: ["chat", "streaming", "structured_output", "json"], models: [{ id: "mock-deterministic-v1", label: "Mock deterministic v1", capabilities: ["chat", "streaming", "structured_output", "json"], inputCostMicrosPerMillion: 0, outputCostMicrosPerMillion: 0, maxOutputTokens: 4096 }] }, create: () => new MockProvider(), supports: (model, capability) => model === "mock-deterministic-v1" && ["chat", "streaming", "structured_output", "json"].includes(capability) },
  { descriptor: { id: "openai", label: "OpenAI Responses", enabled: true, activation: "backend_credential_required", secretRequired: true, capabilities: ["chat", "streaming", "structured_output", "json", "vision", "tool_calling"], models: [{ id: "gpt-5.6-luna", label: "GPT-5.6 Luna", capabilities: ["chat", "streaming", "structured_output", "json", "vision", "tool_calling"], inputCostMicrosPerMillion: 200000, outputCostMicrosPerMillion: 1200000 }] }, create: () => new OpenAiResponsesProvider(), supports: (model, capability) => model === "gpt-5.6-luna" && ["chat", "streaming", "structured_output", "json", "vision", "tool_calling"].includes(capability) },
  { descriptor: { id: "anthropic", label: "Anthropic Messages", enabled: ANTHROPIC_PROVIDER_ENABLED, activation: ANTHROPIC_PROVIDER_ENABLED ? "backend_credential_required" : "disabled", secretRequired: true, capabilities: ["chat", "streaming", "structured_output", "json"], models: [{ id: ANTHROPIC_HAIKU_4_5_MODEL, label: "Claude Haiku 4.5", capabilities: ["chat", "streaming", "structured_output", "json"], inputCostMicrosPerMillion: 1_000_000, outputCostMicrosPerMillion: 5_000_000, contextWindow: 200_000, maxOutputTokens: 64_000 }] }, create: () => ANTHROPIC_PROVIDER_ENABLED ? new AnthropicMessagesProvider() : undefined, supports: (model, capability) => model === ANTHROPIC_HAIKU_4_5_MODEL && ["chat", "streaming", "structured_output", "json"].includes(capability) },
  { descriptor: { id: "gemini", label: "Google Gemini", enabled: false, activation: "disabled", secretRequired: true, capabilities: ["chat", "streaming", "structured_output", "json", "vision", "tool_calling"], models: [] }, create: () => undefined, supports: () => false },
  { descriptor: { id: "bedrock", label: "Amazon Bedrock", enabled: false, activation: "disabled", secretRequired: true, capabilities: ["chat", "streaming", "structured_output", "json", "vision", "tool_calling"], models: [] }, create: () => undefined, supports: () => false },
  { descriptor: { id: "azure-openai", label: "Azure OpenAI", enabled: false, activation: "disabled", secretRequired: true, capabilities: ["chat", "streaming", "structured_output", "json", "vision", "tool_calling"], models: [] }, create: () => undefined, supports: () => false },
  { descriptor: { id: "ollama", label: "Ollama", enabled: false, activation: "disabled", secretRequired: false, capabilities: ["chat", "streaming", "structured_output", "json", "vision", "tool_calling"], models: [] }, create: () => undefined, supports: () => false },
];

export class ProviderRegistry {
  constructor(private readonly factories: readonly ProviderFactory[] = providers) {}
  list(): readonly ProviderDescriptor[] { return this.factories.map(factory => factory.descriptor); }
  descriptor(id: string): ProviderDescriptor | undefined { return this.factories.find(factory => factory.descriptor.id === id)?.descriptor; }
  models(providerId: string): readonly ProviderModel[] { return this.descriptor(providerId)?.models ?? []; }
  model(providerId: string, modelId: string): ProviderModel | undefined { return this.descriptor(providerId)?.models.find(model => model.id === modelId); }
  supports(selection: ProviderSelection, capability: ProviderCapability) { return this.factories.find(factory => factory.descriptor.id === selection.providerId)?.supports(selection.modelId, capability) ?? false; }
  validate(selection: ProviderSelection, requiredCapabilities: readonly ProviderCapability[] = []): readonly ProviderSelectionIssue[] { const provider = this.descriptor(selection.providerId); if (!provider) return [{ code: "AI_PROVIDER_UNKNOWN", message: "Provider is not registered" }]; if (!provider.enabled || provider.activation === "disabled") return [{ code: "AI_PROVIDER_DISABLED", message: "Provider is disabled" }]; if (!this.model(selection.providerId, selection.modelId)) return [{ code: "AI_PROVIDER_MODEL_UNKNOWN", message: "Model is not registered for the selected provider" }]; return requiredCapabilities.filter(capability => !this.supports(selection, capability)).map(capability => ({ code: "AI_PROVIDER_CAPABILITY_UNSUPPORTED", message: `Selected model does not support ${capability}`, capability })); }
  create(providerId: string): AIProvider | undefined { const descriptor = this.descriptor(providerId); return descriptor?.enabled && descriptor.activation !== "disabled" ? this.factories.find(factory => factory.descriptor.id === providerId)?.create() : undefined; }
}

export const providerRegistry = new ProviderRegistry();
