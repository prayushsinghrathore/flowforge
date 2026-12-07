import { NormalizedProviderError } from "./providerErrors";

export type SecretResolutionRequest = Readonly<{ workspaceId: string; providerId: string; credentialReferenceId?: string }>;
export interface SecretResolver { resolve(request: SecretResolutionRequest): Promise<string>; }

const LOCAL_PROVIDER_ENV: Readonly<Record<string, readonly string[]>> = Object.freeze({
  openai: ["OPENAI_API_KEY"],
  anthropic: ["ANTHROPIC_API_KEY"],
  gemini: ["GOOGLE_API_KEY", "GEMINI_API_KEY"],
  "azure-openai": ["AZURE_OPENAI_API_KEY"],
});

/** Development resolver only. It reads a provider-specific process environment value during backend execution and returns it only to an adapter. */
export class LocalSecretResolver implements SecretResolver {
  constructor(private readonly environment: Readonly<Record<string, string | undefined>> = process.env) {}
  async resolve(request: SecretResolutionRequest): Promise<string> {
    const environmentKeys = LOCAL_PROVIDER_ENV[request.providerId] ?? [];
    const referenceKey = request.credentialReferenceId ? `FLOWFORGE_CREDENTIAL_${request.credentialReferenceId.replace(/[^A-Za-z0-9]/g, "_").toUpperCase()}` : undefined;
    const value = (referenceKey ? this.environment[referenceKey]?.trim() : undefined) ?? environmentKeys.map(key => this.environment[key]?.trim()).find(Boolean);
    if (!value) throw new NormalizedProviderError("AI_PROVIDER_AUTHENTICATION", "A backend provider credential is not configured for this workspace provider", false);
    return value;
  }
}
