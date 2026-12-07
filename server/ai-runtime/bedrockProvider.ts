import { BedrockRuntimeClient, ConverseCommand, ConverseStreamCommand, type Message } from "@aws-sdk/client-bedrock-runtime";
import { NormalizedProviderError, normalizeProviderError } from "./providerErrors";
import type { AIProvider, AIProviderRequest, ProviderResult, ProviderStreamChunk } from "./types";

function estimate(request: AIProviderRequest) {
  const input = (request.systemPrompt.match(/\S+/g)?.length ?? 0) + (request.userPrompt.match(/\S+/g)?.length ?? 0);
  return { input, output: Math.min(request.maxTokens, Math.max(1, Math.ceil(input / 2))) };
}

function providerError(error: unknown) {
  const candidate = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  const status = candidate?.$metadata?.httpStatusCode ?? (candidate?.name === "ThrottlingException" ? 429 : candidate?.name === "AccessDeniedException" ? 403 : undefined);
  return normalizeProviderError(Object.assign(new Error("Amazon Bedrock request failed"), { status }));
}

/** Uses the AWS SDK credential chain (ECS task role in production); no static AWS keys are required. */
export class BedrockConverseProvider implements AIProvider {
  readonly id = "bedrock";
  private readonly client: BedrockRuntimeClient;
  constructor(private readonly region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-south-1", client?: BedrockRuntimeClient) {
    this.client = client ?? new BedrockRuntimeClient({ region: this.region, maxAttempts: 2 });
  }
  validate(request: AIProviderRequest) {
    const issues = [];
    if (!request.model.trim()) issues.push({ code: "AI_PROVIDER_MODEL_UNSUPPORTED", message: "An Amazon Bedrock foundation model ID is required" });
    if (!Number.isInteger(request.maxTokens) || request.maxTokens < 1 || request.maxTokens > 128_000) issues.push({ code: "AI_PROVIDER_MAX_TOKENS_INVALID", message: "Max tokens must be between 1 and 128000" });
    if (!Number.isInteger(request.timeoutMs) || request.timeoutMs < 100 || request.timeoutMs > 120_000) issues.push({ code: "AI_PROVIDER_TIMEOUT_INVALID", message: "Timeout must be between 100 and 120000 milliseconds" });
    return issues;
  }
  estimateTokens(request: AIProviderRequest) { return estimate(request); }
  estimateCost() { return 0; }
  metadata() { return { adapter: "aws-bedrock-converse-v1", region: this.region, externalNetwork: true, streaming: true, structuredOutput: "flowforge-validated-json", requestRedacted: true, responseRedacted: true, credentialSource: "aws-sdk-default-provider-chain", pricingAvailable: false }; }
  private input(request: AIProviderRequest): ConstructorParameters<typeof ConverseCommand>[0] {
    const systemPrompt = request.responseSchema ? `${request.systemPrompt}\nReturn only JSON that matches this schema:\n${JSON.stringify(request.responseSchema)}` : request.systemPrompt;
    const messages: Message[] = [{ role: "user", content: [{ text: request.userPrompt }] }];
    return { modelId: request.model, messages, ...(systemPrompt ? { system: [{ text: systemPrompt }] } : {}), inferenceConfig: { maxTokens: request.maxTokens, temperature: request.temperature } };
  }
  async execute(request: AIProviderRequest): Promise<ProviderResult> {
    const issues = this.validate(request); if (issues.length) throw new Error(issues.map(item => item.message).join(" · "));
    const started = Date.now();
    try {
      const response = await this.client.send(new ConverseCommand(this.input(request)), { abortSignal: AbortSignal.timeout(request.timeoutMs) });
      const completion = response.output?.message?.content?.map(part => part.text ?? "").join("") ?? "";
      const usage = response.usage;
      return { completion, estimatedInputTokens: usage?.inputTokens ?? estimate(request).input, estimatedOutputTokens: usage?.outputTokens ?? estimate(request).output, simulatedLatencyMs: Date.now() - started, metadata: { ...this.metadata(), providerLatencyMs: Date.now() - started, dryRun: false } };
    } catch (error) { throw providerError(error); }
  }
  async *stream(request: AIProviderRequest): AsyncIterable<ProviderStreamChunk> {
    if (request.dryRun) { yield { kind: "completed", result: await this.execute(request) }; return; }
    const started = Date.now(); let completion = ""; let inputTokens = estimate(request).input; let outputTokens = 0;
    try {
      const response = await this.client.send(new ConverseStreamCommand(this.input(request)), { abortSignal: AbortSignal.timeout(request.timeoutMs) });
      if (!response.stream) throw new NormalizedProviderError("AI_PROVIDER_INTERNAL", "Amazon Bedrock streaming response had no event stream", true);
      for await (const event of response.stream) {
        const delta = event.contentBlockDelta?.delta?.text;
        if (delta) { completion += delta; yield { kind: "token", text: delta }; }
        if (event.metadata?.usage?.inputTokens !== undefined) inputTokens = event.metadata.usage.inputTokens;
        if (event.metadata?.usage?.outputTokens !== undefined) outputTokens = event.metadata.usage.outputTokens;
        if (event.internalServerException || event.modelStreamErrorException || event.validationException || event.throttlingException || event.serviceUnavailableException) throw new NormalizedProviderError("AI_PROVIDER_UNAVAILABLE", "Amazon Bedrock streaming failed", true);
      }
      yield { kind: "completed", result: { completion, estimatedInputTokens: inputTokens, estimatedOutputTokens: outputTokens || estimate({ ...request, userPrompt: completion }).output, simulatedLatencyMs: Date.now() - started, metadata: { ...this.metadata(), providerLatencyMs: Date.now() - started, dryRun: false } } };
    } catch (error) { throw error instanceof NormalizedProviderError ? error : providerError(error); }
  }
}
