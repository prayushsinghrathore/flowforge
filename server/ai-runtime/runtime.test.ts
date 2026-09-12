import { describe, expect, it } from "vitest";
import { MockProvider } from "./mockProvider";
import { aiRuntimeFor } from "./nodeRuntime";
import { renderPrompt, renderTemplate, PromptTemplateError } from "./prompt";
import { assignRuntimeVariable, createRuntimeVariables, resolveVariable, RuntimeVariableError } from "./variables";

const context = (type: "ai.variable" | "ai.prompt" | "ai.llm", configuration: Record<string, unknown>) => ({ executionId: "execution-a", workflowId: "workflow-a", dryRun: true, sequence: 1, variables: createRuntimeVariables({ customer: { name: "Ada" }, order: { total: 24 } }), memory: { nodeResults: {} }, node: { id: "node-a", type, category: "ai" as const, position: { x: 0, y: 0 }, configuration } });

describe("Phase 5A AI runtime foundation", () => {
  it("resolves nested immutable runtime variables and rejects missing expressions", () => {
    const variables = createRuntimeVariables({ customer: { name: "Ada" } });
    const next = assignRuntimeVariable(variables, "workflow", { id: "flow-a" });
    expect(resolveVariable(next, "customer.name")).toBe("Ada");
    expect(resolveVariable(next, "workflow.id")).toBe("flow-a");
    expect(variables).not.toHaveProperty("workflow");
    expect(() => resolveVariable(next, "customer.missing")).toThrow(RuntimeVariableError);
  });

  it("renders preview-safe prompts, supports escaping, and identifies missing variables", () => {
    const variables = createRuntimeVariables({ customer: { name: "Ada" } });
    expect(renderTemplate("Hello {{ customer.name }} and \\{{literal}}", variables).value).toBe("Hello Ada and {{literal}}");
    expect(renderPrompt("System {{customer.name}}", "Order {{customer.name}}", variables)).toMatchObject({ variables: ["customer.name"] });
    try { renderTemplate("Hello {{ customer.missing }}", variables); throw new Error("Expected missing variable to fail"); }
    catch (error) { expect(error).toMatchObject({ name: "PromptTemplateError", code: "PROMPT_VARIABLE_MISSING" } satisfies Partial<PromptTemplateError>); }
  });

  it("keeps the mock provider deterministic while emitting token, latency, stream, and adapter metadata", async () => {
    const provider = new MockProvider();
    const request = { model: "mock-deterministic-v1", systemPrompt: "Be concise", userPrompt: "Summarize Ada", temperature: 0, maxTokens: 64, timeoutMs: 5000, dryRun: true };
    const [first, second] = await Promise.all([provider.execute(request), provider.execute(request)]);
    const chunks: string[] = []; let completed = false; for await (const chunk of provider.stream(request)) { if (chunk.kind === "token") chunks.push(chunk.text!); if (chunk.kind === "completed") completed = true; }
    expect(first).toEqual(second); expect(chunks.join("")).toBe(first.completion); expect(completed).toBe(true); expect(first).toMatchObject({ estimatedInputTokens: expect.any(Number), simulatedLatencyMs: expect.any(Number), metadata: { deterministic: true, externalNetwork: false } });
  });

  it("executes variable, prompt, and LLM nodes through one serializable runtime interface", async () => {
    const variable = aiRuntimeFor("ai.variable")!; const prompt = aiRuntimeFor("ai.prompt")!; const llm = aiRuntimeFor("ai.llm")!;
    const variableResult = await variable.dryRun(context("ai.variable", { name: "greeting", valueType: "string", value: "Hello {{customer.name}}" }));
    const promptResult = await prompt.debug({ ...context("ai.prompt", { systemPrompt: "Support", userPrompt: "{{greeting}} · {{order.total}}" }), variables: variableResult.variables });
    const llmResult = await llm.execute({ ...context("ai.llm", { provider: "mock", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Support", userPrompt: "{{greeting}}" }), variables: promptResult.variables });
    expect(variableResult.output).toMatchObject({ name: "greeting", value: "Hello Ada" });
    expect(promptResult.debug.renderedPrompt).toMatchObject({ userPrompt: "Hello Ada · 24" });
    expect(llm.serialize(llmResult)).toMatchObject({ completion: expect.stringContaining("Mock completion"), metadata: { estimatedInputTokens: expect.any(Number) } });
  });

  it("emits deterministic streaming lifecycle events and validates structured mock output", async () => {
    const events: string[] = [];
    const llm = aiRuntimeFor("ai.llm")!;
    const result = await llm.dryRun({ ...context("ai.llm", { provider: "mock", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Return structured output", userPrompt: "Customer {{customer.name}}", structuredOutputEnabled: true, outputSchema: JSON.stringify({ type: "object", required: ["name", "score"], properties: { name: { type: "string", minLength: 1 }, score: { type: "number", minimum: 1 } } }) }), events: { emit: event => events.push(event.type) } });
    expect(events).toEqual(expect.arrayContaining(["StreamingStarted", "ChunkReceived", "StreamingFinished", "ValidationSucceeded"]));
    expect(result.output).toMatchObject({ structuredOutput: { name: expect.any(String), score: expect.any(Number) } });
    expect(result.debug.structuredOutput).toMatchObject({ enabled: true, valid: true });
  });

  it("fails structured output safely and publishes a validation failure event", async () => {
    const events: string[] = []; const llm = aiRuntimeFor("ai.llm")!;
    await expect(llm.dryRun({ ...context("ai.llm", { provider: "mock", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Return structured output", userPrompt: "Customer {{customer.name}}", structuredOutputEnabled: true, forceInvalidStructuredOutput: true, outputSchema: JSON.stringify({ type: "object", required: ["name"], properties: { name: { type: "string" } } }) }), events: { emit: event => events.push(event.type) } })).rejects.toMatchObject({ name: "StructuredOutputValidationError" });
    expect(events).toEqual(expect.arrayContaining(["StreamingStarted", "StreamingFinished", "ValidationFailed"]));
  });
});
