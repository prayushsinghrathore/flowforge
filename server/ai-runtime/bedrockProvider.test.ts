import { describe, expect, it, vi } from "vitest";
import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { BedrockConverseProvider } from "./bedrockProvider";

const request = { model: "amazon.nova-micro-v1:0", systemPrompt: "Use this schema", userPrompt: "Return a result", temperature: 0, maxTokens: 40, timeoutMs: 1000, dryRun: false, responseSchema: { type: "object" as const, properties: { ok: { type: "boolean" as const } }, required: ["ok"] } };

describe("Amazon Bedrock Converse adapter", () => {
  it("executes a schema-guided Converse call and reports provider token usage", async () => {
    let command: any;
    const client = { send: vi.fn(async value => { command = value; return { output: { message: { content: [{ text: '{"ok":true}' }] } }, usage: { inputTokens: 6, outputTokens: 3 } }; }) } as unknown as BedrockRuntimeClient;
    const provider = new BedrockConverseProvider("ap-south-1", client);
    const result = await provider.execute(request);
    expect(command.input).toMatchObject({ modelId: request.model, inferenceConfig: { maxTokens: 40 }, system: [{ text: expect.stringContaining(JSON.stringify(request.responseSchema)) }] });
    expect(result).toMatchObject({ completion: '{"ok":true}', estimatedInputTokens: 6, estimatedOutputTokens: 3, metadata: { credentialSource: "aws-sdk-default-provider-chain", pricingAvailable: false } });
  });

  it("streams Converse text deltas and returns usage", async () => {
    const stream = (async function* () {
      yield { contentBlockDelta: { delta: { text: "Hello" } } };
      yield { contentBlockDelta: { delta: { text: " Bedrock" } } };
      yield { metadata: { usage: { inputTokens: 5, outputTokens: 2 } } };
    })();
    const client = { send: vi.fn(async () => ({ stream })) } as unknown as BedrockRuntimeClient;
    const provider = new BedrockConverseProvider("ap-south-1", client);
    const chunks = [];
    for await (const chunk of provider.stream({ ...request, responseSchema: undefined })) chunks.push(chunk);
    expect(chunks).toEqual([{ kind: "token", text: "Hello" }, { kind: "token", text: " Bedrock" }, expect.objectContaining({ kind: "completed", result: expect.objectContaining({ completion: "Hello Bedrock", estimatedInputTokens: 5, estimatedOutputTokens: 2 }) })]);
  });
});
