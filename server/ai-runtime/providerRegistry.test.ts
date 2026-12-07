import { describe, expect, it } from "vitest";
import { MockProvider } from "./mockProvider";
import { AnthropicMessagesProvider, OpenAiCompatibleChatProvider, OpenAiResponsesProvider } from "./openAiProvider";
import { calculateProviderUsage } from "./providerContracts";
import { normalizeProviderError } from "./providerErrors";
import { ANTHROPIC_FALLBACK_ENABLED, ANTHROPIC_HAIKU_4_5_MODEL, providerRegistry } from "./providerRegistry";
import { LocalSecretResolver } from "./secretResolver";
import { RuntimeEventCollector } from "./events";

const request = { model: "gpt-5.6-luna", systemPrompt: "System", userPrompt: "Hello provider", temperature: 0, maxTokens: 24, timeoutMs: 5000, dryRun: false, workspaceId: "workspace-1", credentialReferenceId: "opaque-reference" } as const;
function response(body: unknown, status = 200, stream?: ReadableStream<Uint8Array>) { return new Response(stream ?? JSON.stringify(body), { status, headers: { "content-type": "application/json" } }); }

describe("Phase 5C provider registry and adapters", () => {
  it("advertises additive model capabilities and computes integer microdollar estimates", () => {
    const descriptor = providerRegistry.descriptor("openai");
    expect(descriptor).toMatchObject({ activation: "backend_credential_required", secretRequired: true }); expect(descriptor?.models[0]).toMatchObject({ id: "gpt-5.6-luna", capabilities: expect.arrayContaining(["streaming", "structured_output"]) });
    const model = providerRegistry.model("openai", "gpt-5.6-luna")!;
    const mock = new MockProvider(); const usage = calculateProviderUsage(mock, { ...request, model: "mock-deterministic-v1", dryRun: true }, model);
    expect(usage).toMatchObject({ promptTokens: expect.any(Number), completionTokens: expect.any(Number), totalTokens: expect.any(Number), estimatedCostMicros: expect.any(Number) });
    expect(providerRegistry.supports({ providerId: "openai", modelId: "gpt-5.6-luna" }, "streaming")).toBe(true);
    expect(providerRegistry.validate({ providerId: "openai", modelId: "gpt-5.6-luna" }, ["streaming", "structured_output"])).toEqual([]);
    expect(providerRegistry.validate({ providerId: "openai", modelId: "missing" })).toEqual([expect.objectContaining({ code: "AI_PROVIDER_MODEL_UNKNOWN" })]);
    expect(providerRegistry.validate({ providerId: "missing", modelId: "missing" })).toEqual([expect.objectContaining({ code: "AI_PROVIDER_UNKNOWN" })]);
    expect(ANTHROPIC_FALLBACK_ENABLED).toBe(false);
    expect(providerRegistry.descriptor("anthropic")).toMatchObject({ enabled: false, activation: "disabled", secretRequired: true });
    expect(providerRegistry.validate({ providerId: "anthropic", modelId: ANTHROPIC_HAIKU_4_5_MODEL }, ["streaming", "structured_output"])).toEqual([expect.objectContaining({ code: "AI_PROVIDER_DISABLED" })]);
    expect(providerRegistry.list().filter(provider => provider.activation === "disabled").map(provider => provider.id)).toEqual(expect.arrayContaining(["anthropic", "gemini", "bedrock", "azure-openai", "ollama"]));
    expect(providerRegistry.create("anthropic")).toBeUndefined();
    expect(providerRegistry.create("ollama")).toBeUndefined();
  });

  it("resolves local secrets only inside an adapter and normalizes missing credentials", async () => {
    await expect(new LocalSecretResolver({}).resolve({ workspaceId: "workspace-1", providerId: "openai" })).rejects.toMatchObject({ code: "AI_PROVIDER_AUTHENTICATION" });
    await expect(new LocalSecretResolver({ OPENAI_API_KEY: "runtime-injected-key" }).resolve({ workspaceId: "workspace-1", providerId: "openai", credentialReferenceId: "opaque-reference" })).resolves.toBe("runtime-injected-key");
    await expect(new LocalSecretResolver({ ANTHROPIC_API_KEY: "runtime-injected-key" }).resolve({ workspaceId: "workspace-1", providerId: "anthropic", credentialReferenceId: "opaque-reference" })).resolves.toBe("runtime-injected-key");
    let captured: RequestInit | undefined; const provider = new OpenAiResponsesProvider({ resolve: async () => "server-only-key" }, "https://api.openai.com/v1", (async (_url, init) => { captured = init; return response({ output_text: "Hello", usage: { input_tokens: 3, output_tokens: 1 } }); }) as typeof fetch);
    const result = await provider.execute(request);
    expect(result).toMatchObject({ completion: "Hello", estimatedInputTokens: 3, estimatedOutputTokens: 1 });
    expect(JSON.stringify(result)).not.toContain("server-only-key");
    expect(result.metadata).toMatchObject({ requestRedacted: true, responseRedacted: true, outboundPolicy: "official-openai-https" });
    expect(captured?.headers).toMatchObject({ authorization: "Bearer server-only-key" }); expect(JSON.parse(String(captured?.body))).toMatchObject({ store: false });
  });

  it("maps OpenAI Responses SSE into provider-neutral chunks and normalized HTTP failures", async () => {
    const encoder = new TextEncoder(); const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(encoder.encode("data: {\"type\":\"response.output_text.delta\",\"delta\":\"Hi\"}\n\ndata: {\"type\":\"response.output_text.delta\",\"delta\":\" there\"}\n\ndata: {\"type\":\"response.completed\",\"response\":{\"usage\":{\"input_tokens\":4,\"output_tokens\":2}}}\n\n")); controller.close(); } });
    const provider = new OpenAiResponsesProvider({ resolve: async () => "server-only-key" }, "https://api.openai.com/v1", (async () => response({}, 200, stream)) as typeof fetch);
    const chunks = []; for await (const chunk of provider.stream(request)) chunks.push(chunk);
    expect(chunks).toEqual([{ kind: "token", text: "Hi" }, { kind: "token", text: " there" }, expect.objectContaining({ kind: "completed", result: expect.objectContaining({ completion: "Hi there", estimatedInputTokens: 4, estimatedOutputTokens: 2 }) })]);
    const failed = new OpenAiResponsesProvider({ resolve: async () => "server-only-key" }, "https://api.openai.com/v1", (async () => response({ error: { message: "Rate limited" } }, 429)) as typeof fetch);
    await expect(failed.execute(request)).rejects.toMatchObject({ code: "AI_PROVIDER_RATE_LIMIT", retryable: true });
    expect(normalizeProviderError(Object.assign(new Error("context length exceeded"), { status: 413 })).code).toBe("AI_PROVIDER_CONTEXT_LENGTH");
  });

  it("allows only the official HTTPS API endpoint and forwards a stable node-attempt idempotency key", async () => {
    expect(() => new OpenAiResponsesProvider({ resolve: async () => "server-only-key" }, "https://untrusted.example/v1")).toThrow(/outbound policy/i);
    let key = ""; const provider = new OpenAiResponsesProvider({ resolve: async () => "server-only-key" }, "https://api.openai.com/v1", (async (_url, init) => { key = (init?.headers as Record<string, string>)["idempotency-key"]; return response({ output_text: "OK", usage: { input_tokens: 1, output_tokens: 1 } }); }) as typeof fetch);
    await provider.execute({ ...request, idempotencyKey: "flowforge:execution:node:0" });
    expect(key).toBe("flowforge:execution:node:0");
  });

  it("uses only the official Anthropic Messages API with server-only credentials and normalized failures", async () => {
    expect(() => new AnthropicMessagesProvider({ resolve: async () => "server-only-key" }, "https://untrusted.example/v1")).toThrow(/outbound policy/i);
    let captured: RequestInit | undefined; const provider = new AnthropicMessagesProvider({ resolve: async () => "server-only-key" }, "https://api.anthropic.com/v1", (async (_url, init) => { captured = init; return response({ content: [{ type: "text", text: "Fallback reply" }], usage: { input_tokens: 3, output_tokens: 2 } }); }) as typeof fetch);
    const result = await provider.execute({ ...request, model: ANTHROPIC_HAIKU_4_5_MODEL });
    expect(result).toMatchObject({ completion: "Fallback reply", estimatedInputTokens: 3, estimatedOutputTokens: 2 });
    expect(result.metadata).toMatchObject({ requestRedacted: true, responseRedacted: true, outboundPolicy: "official-anthropic-https" });
    expect(captured?.headers).toMatchObject({ "x-api-key": "server-only-key", "anthropic-version": "2023-06-01" }); expect(JSON.parse(String(captured?.body))).toMatchObject({ model: ANTHROPIC_HAIKU_4_5_MODEL, stream: false, messages: [{ role: "user", content: "Hello provider" }] });
    const failed = new AnthropicMessagesProvider({ resolve: async () => "server-only-key" }, "https://api.anthropic.com/v1", (async () => response({ error: { message: "Rate limited", type: "rate_limit_error" } }, 429)) as typeof fetch);
    await expect(failed.execute({ ...request, model: ANTHROPIC_HAIKU_4_5_MODEL })).rejects.toMatchObject({ code: "AI_PROVIDER_RATE_LIMIT", retryable: true });
  });

  it("calls Gemini and Azure OpenAI through their official compatible endpoints with server-only keys", async () => {
    let geminiUrl = ""; let geminiInit: RequestInit | undefined;
    const gemini = new OpenAiCompatibleChatProvider("gemini", { resolve: async () => "google-server-key" }, undefined, (async (url, init) => { geminiUrl = String(url); geminiInit = init; return response({ choices: [{ message: { content: "Gemini reply" } }], usage: { prompt_tokens: 5, completion_tokens: 2 } }); }) as typeof fetch);
    const geminiResult = await gemini.execute({ ...request, model: "gemini-2.5-flash", responseSchema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] } });
    expect(geminiUrl).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect((geminiInit?.headers as Record<string, string>).authorization).toBe("Bearer google-server-key");
    expect(JSON.parse(String(geminiInit?.body))).toMatchObject({ model: "gemini-2.5-flash", response_format: { type: "json_schema" } });
    expect(geminiResult).toMatchObject({ completion: "Gemini reply", estimatedInputTokens: 5, estimatedOutputTokens: 2 });
    expect(JSON.stringify(geminiResult)).not.toContain("google-server-key");

    let azureInit: RequestInit | undefined;
    const azure = new OpenAiCompatibleChatProvider("azure-openai", { resolve: async () => "azure-server-key" }, "https://team.openai.azure.com/openai/v1", (async (_url, init) => { azureInit = init; return response({ choices: [{ message: { content: "Azure reply" } }] }); }) as typeof fetch);
    const azureResult = await azure.execute({ ...request, model: "flowforge-deployment" });
    expect((azureInit?.headers as Record<string, string>)['api-key']).toBe("azure-server-key");
    expect(JSON.parse(String(azureInit?.body))).toMatchObject({ model: "flowforge-deployment" });
    expect(azureResult.completion).toBe("Azure reply");
    expect(() => new OpenAiCompatibleChatProvider("azure-openai", { resolve: async () => "key" }, "https://untrusted.example/openai/v1")).toThrow(/official HTTPS API/i);
  });

  it("redacts OpenAI response chunks and invalid structured-output content from persisted runtime events", () => {
    const collector = new RuntimeEventCollector();
    collector.emit({ type: "StreamingStarted", executionId: "execution-1", nodeId: "node-1", sequence: 1, at: "2026-08-26T00:00:00.000Z", data: { provider: "openai" } });
    collector.emit({ type: "ChunkReceived", executionId: "execution-1", nodeId: "node-1", sequence: 1, at: "2026-08-26T00:00:01.000Z", data: { chunk: "sensitive generated response", index: 1 } });
    collector.emit({ type: "ValidationFailed", executionId: "execution-1", nodeId: "node-1", sequence: 1, at: "2026-08-26T00:00:02.000Z", data: { errors: ["invalid"], receivedOutput: "sensitive invalid output" } });
    expect(collector.snapshot()).toEqual(expect.arrayContaining([expect.objectContaining({ type: "ChunkReceived", data: { index: 1, chunkLength: 28, responseRedacted: true } }), expect.objectContaining({ type: "ValidationFailed", data: { errors: ["invalid"], receivedOutput: "[redacted 24 characters]", responseRedacted: true } })]));
    expect(JSON.stringify(collector.snapshot())).not.toContain("sensitive");
  });
});
