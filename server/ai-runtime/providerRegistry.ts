import { MockProvider } from "./mockProvider";
import { BedrockConverseProvider } from "./bedrockProvider";
import { AnthropicMessagesProvider, OpenAiCompatibleChatProvider, OpenAiResponsesProvider } from "./openAiProvider";
import type { ProviderCapability, ProviderDescriptor, ProviderFactory, ProviderModel, ProviderSelection, ProviderSelectionIssue } from "./providerContracts";
import type { AIProvider } from "./types";

export const ANTHROPIC_HAIKU_5_5_MODEL = "claude-haiku-5-5";
export const ANTHROPIC_PROVIDER_ENABLED = process.env.FLOWFORGE_ANTHROPIC_ENABLED === "true" || Boolean(process.env.ANTHROPIC_API_KEY?.trim());
export const ANTHROPIC_FALLBACK_ENABLED = process.env.FLOWFORGE_ANTHROPIC_FALLBACK === "true";
export const PROVIDER_FALLBACK_ENABLED = process.env.FLOWFORGE_PROVIDER_FALLBACK === "true" || ANTHROPIC_FALLBACK_ENABLED;
const OPENAI_MODEL = process.env.FLOWFORGE_OPENAI_MODEL?.trim() || "gpt-6-luna";
const ANTHROPIC_MODEL = process.env.FLOWFORGE_ANTHROPIC_MODEL?.trim() || ANTHROPIC_HAIKU_5_5_MODEL;
const GEMINI_MODEL = process.env.FLOWFORGE_GEMINI_MODEL?.trim() || "gemini-3.8-flash";
const GEMINI_ENABLED = Boolean((process.env.GOOGLE_API_KEY ?? process.env.GEMINI_API_KEY)?.trim());
const AZURE_MODEL = process.env.AZURE_OPENAI_DEPLOYMENT?.trim() ?? "";
const AZURE_ENABLED = Boolean(process.env.AZURE_OPENAI_API_KEY?.trim() && AZURE_MODEL && process.env.AZURE_OPENAI_ENDPOINT?.trim());
const BEDROCK_MODEL = process.env.FLOWFORGE_BEDROCK_MODEL?.trim() ?? "";
const BEDROCK_ENABLED = process.env.FLOWFORGE_BEDROCK_ENABLED === "true" && Boolean(BEDROCK_MODEL);
function configuredRate(name: string) { const value = Number(process.env[name] ?? 0); return Number.isSafeInteger(value) && value >= 0 ? value : 0; }
const AZURE_INPUT_RATE = configuredRate("FLOWFORGE_AZURE_INPUT_COST_MICROS_PER_MILLION");
const AZURE_OUTPUT_RATE = configuredRate("FLOWFORGE_AZURE_OUTPUT_COST_MICROS_PER_MILLION");
const BEDROCK_INPUT_RATE = configuredRate("FLOWFORGE_BEDROCK_INPUT_COST_MICROS_PER_MILLION");
const BEDROCK_OUTPUT_RATE = configuredRate("FLOWFORGE_BEDROCK_OUTPUT_COST_MICROS_PER_MILLION");
const chatCapabilities = ["chat", "streaming", "structured_output", "json"] as const;

const providers: readonly ProviderFactory[] = [
  { descriptor: { id: "mock", label: "Deterministic Mock", enabled: true, activation: "ready", secretRequired: false, capabilities: ["chat", "streaming", "structured_output", "json"], models: [{ id: "mock-deterministic-v1", label: "Mock deterministic v1", capabilities: ["chat", "streaming", "structured_output", "json"], inputCostMicrosPerMillion: 0, outputCostMicrosPerMillion: 0, maxOutputTokens: 4096 }] }, create: () => new MockProvider(), supports: (model, capability) => model === "mock-deterministic-v1" && ["chat", "streaming", "structured_output", "json"].includes(capability) },
  { descriptor: { id: "openai", label: "OpenAI Responses", enabled: true, activation: "backend_credential_required", secretRequired: true, capabilities: chatCapabilities, models: [{ id: OPENAI_MODEL, label: `OpenAI (${OPENAI_MODEL})`, capabilities: chatCapabilities, inputCostMicrosPerMillion: 100_000, outputCostMicrosPerMillion: 500_000, maxOutputTokens: 128_000 }] }, create: () => new OpenAiResponsesProvider(), supports: (model, capability) => model === OPENAI_MODEL && chatCapabilities.includes(capability as typeof chatCapabilities[number]) },
  { descriptor: { id: "anthropic", label: "Anthropic Messages", enabled: ANTHROPIC_PROVIDER_ENABLED, activation: ANTHROPIC_PROVIDER_ENABLED ? "backend_credential_required" : "disabled", secretRequired: true, capabilities: chatCapabilities, models: [{ id: ANTHROPIC_MODEL, label: `Claude (${ANTHROPIC_MODEL})`, capabilities: chatCapabilities, inputCostMicrosPerMillion: 100_000, outputCostMicrosPerMillion: 500_000, contextWindow: 200_000, maxOutputTokens: 64_000 }] }, create: () => ANTHROPIC_PROVIDER_ENABLED ? new AnthropicMessagesProvider() : undefined, supports: (model, capability) => model === ANTHROPIC_MODEL && chatCapabilities.includes(capability as typeof chatCapabilities[number]) },
  // Use the announced Jan 2027 standard rate now so quota estimates never understate the scheduled price increase.
  { descriptor: { id: "gemini", label: "Google Gemini", enabled: GEMINI_ENABLED, activation: GEMINI_ENABLED ? "backend_credential_required" : "disabled", secretRequired: true, capabilities: chatCapabilities, models: [{ id: GEMINI_MODEL, label: `Gemini (${GEMINI_MODEL})`, capabilities: chatCapabilities, inputCostMicrosPerMillion: 1_500_000, outputCostMicrosPerMillion: 7_500_000, maxOutputTokens: 8192 }] }, create: () => GEMINI_ENABLED ? new OpenAiCompatibleChatProvider("gemini") : undefined, supports: (model, capability) => model === GEMINI_MODEL && chatCapabilities.includes(capability as typeof chatCapabilities[number]) },
  { descriptor: { id: "bedrock", label: "Amazon Bedrock Converse", enabled: BEDROCK_ENABLED, activation: BEDROCK_ENABLED ? "backend_credential_required" : "disabled", secretRequired: false, capabilities: chatCapabilities, models: BEDROCK_MODEL ? [{ id: BEDROCK_MODEL, label: `Bedrock (${BEDROCK_MODEL})`, capabilities: chatCapabilities, inputCostMicrosPerMillion: BEDROCK_INPUT_RATE, outputCostMicrosPerMillion: BEDROCK_OUTPUT_RATE, pricingAvailable: BEDROCK_INPUT_RATE > 0 && BEDROCK_OUTPUT_RATE > 0, maxOutputTokens: 8192 }] : [] }, create: () => BEDROCK_ENABLED ? new BedrockConverseProvider() : undefined, supports: (model, capability) => Boolean(BEDROCK_MODEL) && model === BEDROCK_MODEL && chatCapabilities.includes(capability as typeof chatCapabilities[number]) },
  { descriptor: { id: "azure-openai", label: "Azure OpenAI", enabled: AZURE_ENABLED, activation: AZURE_ENABLED ? "backend_credential_required" : "disabled", secretRequired: true, capabilities: chatCapabilities, models: AZURE_MODEL ? [{ id: AZURE_MODEL, label: `Azure deployment (${AZURE_MODEL})`, capabilities: chatCapabilities, inputCostMicrosPerMillion: AZURE_INPUT_RATE, outputCostMicrosPerMillion: AZURE_OUTPUT_RATE, pricingAvailable: AZURE_INPUT_RATE > 0 && AZURE_OUTPUT_RATE > 0, maxOutputTokens: 8192 }] : [] }, create: () => AZURE_ENABLED ? new OpenAiCompatibleChatProvider("azure-openai") : undefined, supports: (model, capability) => Boolean(AZURE_MODEL) && model === AZURE_MODEL && chatCapabilities.includes(capability as typeof chatCapabilities[number]) },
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
